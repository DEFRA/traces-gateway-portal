import Joi from 'joi'

import { formatDate } from '#/config/nunjucks/filters/format-date.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import {
  getCachedServicesHealth,
  getServiceHealth,
  getServices,
  getServicesHealth,
  healthStatus
} from '#/server/common/helpers/service-health/service-health.js'

const checking = 'checking'
const checkedAtFormat = "HH:mm:ss 'on' d MMMM yyyy"

const statusTags = {
  [checking]: { text: 'Checking', colour: 'grey' },
  [healthStatus.healthy]: { text: 'Healthy', colour: 'green' },
  [healthStatus.degraded]: { text: 'Degraded', colour: 'yellow' },
  [healthStatus.unhealthy]: { text: 'Unavailable', colour: 'red' }
}

/**
 * Shows the health of each service in the healthChecks.services config.
 * The page is sent straight away: services with a recent result show it, the rest show "Checking" and the
 * browser fetches each one from /service-health/services/{index} (see src/client/javascripts/service-health.js).
 * Without JavaScript, /service-health?wait=true waits for every result before sending the page.
 * The services are called from the server; only their display name and status reach the browser.
 */
export const serviceHealthController = {
  options: {
    validate: {
      query: Joi.object({
        wait: Joi.boolean().default(false)
      })
    }
  },
  async handler(request, h) {
    const results = request.query.wait
      ? await getServicesHealth()
      : startChecks()
    const rows = results.map((result, index) => toRowModel(index, result))
    const finished = results.every(Boolean)
    const problems = rows.filter((row) => row.problem).length

    return h.view('service-health/index', {
      pageTitle: 'Service health',
      hasServices: rows.length > 0,
      finished,
      problemSummary: finished ? summariseProblems(problems) : null,
      checkedAt: finished ? earliestCheck(results) : null,
      rows
    })
  }
}

/**
 * The result for one service, for the browser to put into the page.
 */
export const serviceHealthResultController = {
  options: {
    validate: {
      params: Joi.object({
        index: Joi.number().integer().min(0).required()
      })
    }
  },
  async handler(request, h) {
    const { index } = request.params
    const service = getServices()[index]

    if (!service) {
      return h
        .response({ message: 'No service with that index' })
        .code(statusCodes.notFound)
    }

    const result = await getServiceHealth(service)
    const row = toRowModel(index, result)

    return h
      .response({
        index,
        problem: row.problem,
        checkedAt: result.checkedAt.toISOString(),
        checkedAtText: formatDate(result.checkedAt, checkedAtFormat),
        rowHtml: await request.render('service-health/row', { row })
      })
      .header('cache-control', 'no-store')
  }
}

/**
 * Starts a check for every service that has no recent result, without waiting for it.
 * @returns {Array<import('#/server/common/helpers/service-health/service-health.js').ServiceHealth|null>}
 */
function startChecks() {
  const cached = getCachedServicesHealth()

  getServices().forEach((service, index) => {
    if (!cached[index]) {
      // The browser asks for this result next; starting now means it is ready sooner. Errors are reported then.
      getServiceHealth(service).catch(() => {})
    }
  })

  return cached
}

export function summariseProblems(count) {
  if (count === 0) {
    return null
  }

  return count === 1
    ? '1 service has problems'
    : `${count} services have problems`
}

function earliestCheck(results) {
  return results.map((result) => result.checkedAt).sort((a, b) => a - b)[0]
}

function toRowModel(index, result) {
  const name = getServices()[index].name

  if (!result) {
    return {
      index,
      name,
      status: checking,
      tag: statusTags[checking],
      responseTime: '',
      details: 'Waiting for a response',
      problem: false
    }
  }

  return {
    index,
    name,
    status: result.status,
    tag: statusTags[result.status],
    responseTime:
      result.responseTimeMs === null
        ? 'Not available'
        : `${result.responseTimeMs.toLocaleString('en-GB')} ms`,
    details: result.description ?? 'No issues',
    problem: result.status !== healthStatus.healthy
  }
}
