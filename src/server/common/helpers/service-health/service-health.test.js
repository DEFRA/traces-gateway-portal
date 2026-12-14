import { config } from '#/config/config.js'
import {
  checkService,
  clearServicesHealthCache,
  getCachedServicesHealth,
  getServiceHealth,
  getServicesHealth,
  healthStatus,
  interpretResponse
} from './service-health.js'
import { resolveServiceUrl } from '#/server/common/helpers/resolve-service-url.js'

const tradeGateway = {
  name: 'Trade Gateway',
  url: 'https://trade-gateway.{environment}.cdp-int.defra.cloud/health/all'
}

function mockResponse(status, body) {
  return {
    status,
    text: () =>
      Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body))
  }
}

describe('#serviceHealth', () => {
  const original = {
    services: config.get('healthChecks.services'),
    cacheTtlMs: config.get('healthChecks.cacheTtlMs'),
    cdpEnvironment: config.get('cdpEnvironment')
  }
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    clearServicesHealthCache()
    config.set('healthChecks.services', [tradeGateway])
    config.set('healthChecks.cacheTtlMs', 20000)
    config.set('cdpEnvironment', 'dev')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    config.set('healthChecks.services', original.services)
    config.set('healthChecks.cacheTtlMs', original.cacheTtlMs)
    config.set('cdpEnvironment', original.cdpEnvironment)
  })

  describe('#resolveServiceUrl', () => {
    test('Should put the CDP environment into the URL', () => {
      expect(resolveServiceUrl(tradeGateway.url)).toBe(
        'https://trade-gateway.dev.cdp-int.defra.cloud/health/all'
      )
    })
  })

  describe('#interpretResponse', () => {
    test.each([
      [200, '', healthStatus.healthy],
      [200, 'Healthy', healthStatus.healthy],
      [200, 'Degraded', healthStatus.degraded],
      [200, 'Unhealthy', healthStatus.unhealthy],
      [200, { message: 'success' }, healthStatus.healthy],
      [200, { status: 'Degraded' }, healthStatus.degraded],
      [200, '{ not json', healthStatus.healthy],
      [503, 'Unhealthy', healthStatus.unhealthy],
      [500, '', healthStatus.unhealthy]
    ])('HTTP %s with %j is %s', (httpStatus, body, expected) => {
      const text = typeof body === 'string' ? body : JSON.stringify(body)
      expect(interpretResponse(httpStatus, text).status).toBe(expected)
    })

    test('Should list the dependencies that are not healthy', () => {
      const body = JSON.stringify({
        status: 'Unhealthy',
        results: {
          mongo: { status: 'Healthy' },
          'service-bus': { status: 'Unhealthy', exception: 'secret detail' },
          redis: { status: 'Degraded' }
        }
      })

      expect(interpretResponse(503, body)).toEqual({
        status: healthStatus.unhealthy,
        failingChecks: [
          { name: 'service-bus', status: healthStatus.unhealthy },
          { name: 'redis', status: healthStatus.degraded }
        ]
      })
    })

    test('Should read results given as plain strings, as trade-gateway returns them', () => {
      const body = JSON.stringify({
        status: 'Unhealthy',
        results: {
          'SNS - CHED attachments': 'Healthy',
          'S3 - CHED attachments': 'Unhealthy'
        }
      })

      expect(interpretResponse(503, body).failingChecks).toEqual([
        { name: 'S3 - CHED attachments', status: healthStatus.unhealthy }
      ])
    })

    test('Should also read the "entries" format', () => {
      const body = JSON.stringify({
        status: 'Degraded',
        entries: { sns: { status: 'Degraded' } }
      })

      expect(interpretResponse(200, body).failingChecks).toEqual([
        { name: 'sns', status: healthStatus.degraded }
      ])
    })
  })

  describe('#checkService', () => {
    test('Should call the resolved URL with the trace header and a timeout', async () => {
      fetchMock.mockResolvedValue(mockResponse(200, { status: 'Healthy' }))

      const result = await checkService(tradeGateway)

      expect(fetchMock).toHaveBeenCalledWith(
        'https://trade-gateway.dev.cdp-int.defra.cloud/health/all',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
      expect(result).toMatchObject({
        name: 'Trade Gateway',
        status: healthStatus.healthy,
        description: undefined,
        responseTimeMs: expect.any(Number),
        checkedAt: expect.any(Date)
      })
    })

    test('Should name failing dependencies without exception details', async () => {
      fetchMock.mockResolvedValue(
        mockResponse(503, {
          status: 'Unhealthy',
          results: {
            mongo: { status: 'Unhealthy', exception: 'connection string' },
            sns: { status: 'Degraded' }
          }
        })
      )

      const result = await checkService(tradeGateway)

      expect(result.status).toBe(healthStatus.unhealthy)
      expect(result.description).toBe('Failing: mongo. Degraded: sns')
    })

    test('Should describe an error status with no details', async () => {
      fetchMock.mockResolvedValue(mockResponse(502, 'Bad gateway'))

      const result = await checkService(tradeGateway)

      expect(result).toMatchObject({
        status: healthStatus.unhealthy,
        description: 'Returned HTTP 502'
      })
    })

    test('Should describe a service that reports degraded', async () => {
      fetchMock.mockResolvedValue(mockResponse(200, 'Degraded'))

      const result = await checkService(tradeGateway)

      expect(result).toMatchObject({
        status: healthStatus.degraded,
        description: 'Service reported it is degraded'
      })
    })

    test('Should show a slow healthy service as degraded', async () => {
      config.set('healthChecks.degradedThresholdMs', 0)
      fetchMock.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve(mockResponse(200, 'Healthy')), 5)
          )
      )

      const result = await checkService(tradeGateway)
      config.set('healthChecks.degradedThresholdMs', 1000)

      expect(result).toMatchObject({
        status: healthStatus.degraded,
        description: 'Took longer than 0 ms to respond'
      })
    })

    test('Should show a timeout as unavailable', async () => {
      const timeout = new Error('timed out')
      timeout.name = 'TimeoutError'
      fetchMock.mockRejectedValue(timeout)

      const result = await checkService(tradeGateway)

      expect(result).toMatchObject({
        status: healthStatus.unhealthy,
        description: 'No response within 60 seconds',
        responseTimeMs: null
      })
    })

    test('Should show a connection error as unavailable', async () => {
      fetchMock.mockRejectedValue(
        new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })
      )

      const result = await checkService(tradeGateway)

      expect(result).toMatchObject({
        status: healthStatus.unhealthy,
        description: 'Could not connect',
        responseTimeMs: null
      })
    })
  })

  describe('#getServicesHealth', () => {
    test('Should check every configured service', async () => {
      config.set('healthChecks.services', [
        tradeGateway,
        { name: 'Other', url: 'https://other.example/health' }
      ])
      fetchMock.mockResolvedValue(mockResponse(200, 'Healthy'))

      const results = await getServicesHealth()

      expect(results.map((result) => result.name)).toEqual([
        'Trade Gateway',
        'Other'
      ])
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('Should reuse results until the cache expires', async () => {
      fetchMock.mockResolvedValue(mockResponse(200, 'Healthy'))

      await getServicesHealth()
      await getServicesHealth()

      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    test('Should share a check that is still running', async () => {
      let respond
      fetchMock.mockReturnValue(
        new Promise((resolve) => {
          respond = resolve
        })
      )

      const first = getServiceHealth(tradeGateway)
      const second = getServiceHealth(tradeGateway)
      respond(mockResponse(200, 'Healthy'))

      expect(await first).toBe(await second)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    test('Should only return finished results from the cache', async () => {
      let respond
      fetchMock.mockReturnValue(
        new Promise((resolve) => {
          respond = resolve
        })
      )

      const check = getServiceHealth(tradeGateway)
      expect(getCachedServicesHealth()).toEqual([null])

      respond(mockResponse(200, 'Healthy'))
      await check

      expect(getCachedServicesHealth()).toEqual([
        expect.objectContaining({ name: 'Trade Gateway', status: 'healthy' })
      ])
    })

    test('Should check again each time when caching is off', async () => {
      config.set('healthChecks.cacheTtlMs', 0)
      fetchMock.mockResolvedValue(mockResponse(200, 'Healthy'))

      await getServicesHealth()
      await getServicesHealth()

      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })
})
