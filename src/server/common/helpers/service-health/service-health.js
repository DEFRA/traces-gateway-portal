import { withTraceId } from '@defra/hapi-tracing'

import { config } from '#/config/config.js'
import { createLogger } from '#/server/common/helpers/logging/logger.js'
import { resolveServiceUrl } from '#/server/common/helpers/resolve-service-url.js'

export const healthStatus = Object.freeze({
  healthy: 'healthy',
  degraded: 'degraded',
  unhealthy: 'unhealthy'
})

/**
 * One entry per service: { promise, result, expiresAt }. While a check is running, expiresAt is Infinity so
 * every request joins the same check; once it finishes, the result is kept for healthChecks.cacheTtlMs.
 */
const cache = new Map()

/** @returns {Array<{ name: string, url: string }>} */
export function getServices() {
  return config.get('healthChecks.services')
}

/**
 * Checks one service from the server, reusing a running or recent check.
 * Results are cached for healthChecks.cacheTtlMs so page views don't hammer the services.
 * Service URLs and error details are logged but never returned for display.
 * @param {{ name: string, url: string }} service
 * @returns {Promise<ServiceHealth>}
 */
export function getServiceHealth(service) {
  const key = cacheKey(service)
  const existing = cache.get(key)

  if (existing && existing.expiresAt > Date.now()) {
    return existing.promise
  }

  const entry = { promise: null, result: null, expiresAt: Infinity }
  entry.promise = checkService(service).then(
    (result) => {
      entry.result = result
      entry.expiresAt = Date.now() + config.get('healthChecks.cacheTtlMs')
      return result
    },
    (error) => {
      // Don't keep a failed check: the next request tries again.
      if (cache.get(key) === entry) {
        cache.delete(key)
      }
      throw error
    }
  )
  cache.set(key, entry)

  return entry.promise
}

/**
 * Checks every configured service, in parallel.
 * @returns {Promise<Array<ServiceHealth>>}
 */
export function getServicesHealth() {
  return Promise.all(getServices().map((service) => getServiceHealth(service)))
}

/**
 * The finished, still-fresh result for each configured service, or null where there isn't one yet.
 * Doesn't start any checks.
 * @returns {Array<ServiceHealth|null>}
 */
export function getCachedServicesHealth() {
  const now = Date.now()

  return getServices().map((service) => {
    const entry = cache.get(cacheKey(service))
    return entry?.result && entry.expiresAt > now ? entry.result : null
  })
}

export function clearServicesHealthCache() {
  cache.clear()
}

function cacheKey(service) {
  return `${service.name}\n${service.url}`
}

/**
 * @param {{ name: string, url: string }} service
 * @returns {Promise<ServiceHealth>}
 */
export async function checkService(service) {
  const logger = createLogger()
  const timeoutMs = config.get('healthChecks.timeoutMs')
  const degradedThresholdMs = config.get('healthChecks.degradedThresholdMs')
  const url = resolveServiceUrl(service.url)
  const started = performance.now()

  const result = (status, description, responseTimeMs) => ({
    name: service.name,
    status,
    description,
    responseTimeMs,
    checkedAt: new Date()
  })

  try {
    const response = await fetch(url, {
      headers: withTraceId(config.get('tracing.header'), {
        accept: 'application/json, text/plain'
      }),
      signal: AbortSignal.timeout(timeoutMs)
    })
    const body = await response.text()
    const responseTimeMs = Math.round(performance.now() - started)
    const reported = interpretResponse(response.status, body)

    let status = reported.status
    let description = describeFailingChecks(reported)

    if (status === healthStatus.unhealthy) {
      description ??= `Returned HTTP ${response.status}`
    } else if (status === healthStatus.degraded) {
      description ??= 'Service reported it is degraded'
    } else if (responseTimeMs > degradedThresholdMs) {
      status = healthStatus.degraded
      description = `Took longer than ${degradedThresholdMs.toLocaleString('en-GB')} ms to respond`
    }

    if (status !== healthStatus.healthy) {
      logger.warn(
        `Health check for ${service.name} at ${url} was ${status} (HTTP ${response.status}, ${responseTimeMs} ms)`
      )
    }

    return result(status, description, responseTimeMs)
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      logger.warn(
        `Health check for ${service.name} at ${url} timed out after ${timeoutMs} ms`
      )
      return result(
        healthStatus.unhealthy,
        `No response within ${timeoutMs / 1000} seconds`,
        null
      )
    }

    logger.warn(
      `Health check for ${service.name} at ${url} failed: ${error?.cause?.code ?? error?.message}`
    )
    return result(healthStatus.unhealthy, 'Could not connect', null)
  }
}

/**
 * Works out a status from a health endpoint's response.
 * - A non-2xx response is unhealthy.
 * - A 2xx response is healthy unless the body reports otherwise: ASP.NET Core health checks return plain text
 *   ("Healthy", "Degraded", "Unhealthy") or JSON with a "status" property.
 * - JSON with "results" (trade-gateway and trade-gateway-publisher's /health/all) or "entries" (the common ASP.NET
 *   UI format) gives the status of each dependency, so the names of failing ones can be shown. Each one's status is
 *   either a string or an object with a "status" property.
 * @param {number} httpStatus
 * @param {string} body
 * @returns {{ status: string, failingChecks: Array<{ name: string, status: string }> }}
 */
export function interpretResponse(httpStatus, body) {
  let reported = body.trim()
  const failingChecks = []

  if (reported.startsWith('{')) {
    try {
      const json = JSON.parse(reported)
      reported = typeof json.status === 'string' ? json.status : ''

      const checks = json.results ?? json.entries
      if (checks && typeof checks === 'object') {
        for (const [name, check] of Object.entries(checks)) {
          // trade-gateway gives each check as a string ("Healthy"); the publisher gives { status: "Healthy", ... }.
          const checkStatus = toHealthStatus(
            typeof check === 'string' ? check : check?.status
          )
          if (checkStatus && checkStatus !== healthStatus.healthy) {
            failingChecks.push({ name, status: checkStatus })
          }
        }
      }
    } catch {
      reported = ''
    }
  }

  if (httpStatus < 200 || httpStatus > 299) {
    return { status: healthStatus.unhealthy, failingChecks }
  }

  return {
    status: toHealthStatus(reported) ?? healthStatus.healthy,
    failingChecks
  }
}

function toHealthStatus(value) {
  if (typeof value !== 'string') {
    return null
  }

  return Object.values(healthStatus).find(
    (status) => status === value.trim().toLowerCase()
  )
}

function describeFailingChecks({ failingChecks }) {
  if (failingChecks.length === 0) {
    return undefined
  }

  const unhealthy = failingChecks
    .filter((check) => check.status === healthStatus.unhealthy)
    .map((check) => check.name)
  const degraded = failingChecks
    .filter((check) => check.status === healthStatus.degraded)
    .map((check) => check.name)

  return [
    unhealthy.length ? `Failing: ${unhealthy.join(', ')}` : null,
    degraded.length ? `Degraded: ${degraded.join(', ')}` : null
  ]
    .filter(Boolean)
    .join('. ')
}

/**
 * @typedef {object} ServiceHealth
 * @property {string} name
 * @property {'healthy'|'degraded'|'unhealthy'} status
 * @property {string|undefined} description
 * @property {number|null} responseTimeMs
 * @property {Date} checkedAt
 */
