import { withTraceId } from '@defra/hapi-tracing'

import { config } from '#/config/config.js'
import { createLogger } from '#/server/common/helpers/logging/logger.js'
import { resolveServiceUrl } from '#/server/common/helpers/resolve-service-url.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

/**
 * The kinds of TRACES document that trade-gateway-publisher can synchronise, worked out from the start of the
 * reference. CHED references start CHEDA, CHEDD, CHEDP or CHEDPP, so "CHED" covers them all.
 * Intra-trade certificates (ITAHCs) have references starting INTRA in TRACES; ITAHC is accepted too.
 * To support another document type, add it here.
 */
export const documentTypes = Object.freeze([
  { prefix: 'CHED', name: 'CHED', path: 'ched' },
  { prefix: 'INTRA', name: 'INTRA', path: 'itahc' },
  { prefix: 'ITAHC', name: 'ITAHC', path: 'itahc' }
])

export const syncOutcome = Object.freeze({
  accepted: 'accepted',
  notFound: 'not-found',
  failed: 'failed'
})

/**
 * @param {string} reference
 * @returns {{ prefix: string, name: string, path: string } | undefined}
 */
export function findDocumentType(reference) {
  const normalised = reference.trim().toUpperCase()
  return documentTypes.find((type) => normalised.startsWith(type.prefix))
}

/**
 * Asks trade-gateway-publisher to fetch a document from TRACES and publish it again.
 * The publisher's URL and any error details are logged but never returned for display.
 * @param {{ name: string, path: string }} documentType
 * @param {string} reference
 * @returns {Promise<string>} one of syncOutcome
 */
export async function syncDocument(documentType, reference) {
  const logger = createLogger()
  const baseUrl = resolveServiceUrl(
    config.get('tradeGatewayPublisher.url')
  ).replace(/\/+$/, '')
  const url = `${baseUrl}/${documentType.path}/${encodeURIComponent(reference)}`
  const timeoutMs = config.get('tradeGatewayPublisher.timeoutMs')

  try {
    const response = await fetch(url, {
      headers: withTraceId(config.get('tracing.header'), {
        accept: 'application/json'
      }),
      signal: AbortSignal.timeout(timeoutMs)
    })

    if (response.ok) {
      logger.info(`Synchronise ${documentType.name} ${reference} was accepted`)
      return syncOutcome.accepted
    }

    if (response.status === statusCodes.notFound) {
      logger.info(`Synchronise ${documentType.name} ${reference}: not found`)
      return syncOutcome.notFound
    }

    const body = await response.text().catch(() => '')
    logger.warn(
      `Synchronise ${documentType.name} ${reference} at ${url} returned HTTP ${response.status}: ${body.slice(0, 500)}`
    )
    return syncOutcome.failed
  } catch (error) {
    logger.warn(
      `Synchronise ${documentType.name} ${reference} at ${url} failed: ${error?.name === 'TimeoutError' ? `no response within ${timeoutMs} ms` : (error?.cause?.code ?? error?.message)}`
    )
    return syncOutcome.failed
  }
}
