import { config } from '#/config/config.js'

const environmentToken = /\{environment\}/gi

/**
 * Puts the CDP environment (dev, test, prod and so on) into a configured service URL,
 * e.g. https://trade-gateway.{environment}.cdp-int.defra.cloud
 * @param {string} url
 * @returns {string}
 */
export function resolveServiceUrl(url) {
  return url.replace(environmentToken, config.get('cdpEnvironment'))
}
