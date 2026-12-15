import { withTraceId } from '@defra/hapi-tracing'

import { config } from '#/config/config.js'
import { createLogger } from '#/server/common/helpers/logging/logger.js'
import { resolveServiceUrl } from '#/server/common/helpers/resolve-service-url.js'

/**
 * Gets when trade-gateway-publisher last polled TRACES and last published to each queue or topic.
 * The publisher's URL and any error details are logged but never returned for display.
 * @returns {Promise<PublisherActivity|null>} null if the activity could not be retrieved
 */
export async function getPublisherActivity() {
  const logger = createLogger()
  const baseUrl = resolveServiceUrl(
    config.get('tradeGatewayPublisher.url')
  ).replace(/\/+$/, '')
  const url = `${baseUrl}/health/activity`
  const timeoutMs = config.get('healthChecks.timeoutMs')

  try {
    const response = await fetch(url, {
      headers: withTraceId(config.get('tracing.header'), {
        accept: 'application/json'
      }),
      signal: AbortSignal.timeout(timeoutMs)
    })

    if (!response.ok) {
      logger.warn(`Activity at ${url} returned HTTP ${response.status}`)
      return null
    }

    const activity = await response.json()

    if (
      !Array.isArray(activity?.polling) ||
      !Array.isArray(activity?.publishing)
    ) {
      logger.warn(`Activity at ${url} was not in the expected format`)
      return null
    }

    return { polling: activity.polling, publishing: activity.publishing }
  } catch (error) {
    logger.warn(
      `Activity at ${url} failed: ${error?.name === 'TimeoutError' ? `no response within ${timeoutMs} ms` : (error?.cause?.code ?? error?.message)}`
    )
    return null
  }
}

/**
 * Times are ISO 8601 strings in UTC, or null if it has never happened.
 * @typedef {object} PublisherActivity
 * @property {Array<{ dataType: string, lastPolledAt: string|null, lastRetrievedAt: string|null, lastFailedAt: string|null }>} polling
 * @property {Array<{ name: string, queueOrTopicName: string, transport: string, lastPublishedAt: string|null, lastFailedAt: string|null }>} publishing
 */
