import { load } from 'cheerio'

import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import {
  clearServicesHealthCache,
  getServicesHealth
} from '#/server/common/helpers/service-health/service-health.js'

function mockResponse(status, body) {
  return { status, text: () => Promise.resolve(JSON.stringify(body)) }
}

function healthyPublisherFailing(url) {
  return Promise.resolve(
    url.includes('publisher')
      ? mockResponse(503, {
          status: 'Unhealthy',
          results: { 'service-bus': { status: 'Unhealthy' } }
        })
      : mockResponse(200, { status: 'Healthy' })
  )
}

function tableRows($) {
  return $('tbody tr')
    .map((_, row) => [
      $(row)
        .find('th, td')
        .map((__, cell) => $(cell).text().trim())
        .get()
    ])
    .get()
}

describe('#serviceHealthController', () => {
  const originalServices = config.get('healthChecks.services')
  let server
  let fetchMock

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  beforeEach(() => {
    clearServicesHealthCache()
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    config.set('healthChecks.services', [
      {
        name: 'Trade Gateway',
        url: 'https://trade-gateway.example/health/all'
      },
      {
        name: 'Trade Gateway Publisher',
        url: 'https://trade-gateway-publisher.example/health/all'
      }
    ])
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    config.set('healthChecks.services', originalServices)
  })

  async function get(url) {
    const response = await server.inject({ method: 'GET', url })
    return { ...response, $: load(response.payload) }
  }

  describe('GET /service-health', () => {
    test('Should show the page straight away while the services are checked', async () => {
      fetchMock.mockReturnValue(new Promise(() => {}))

      const { $, statusCode, payload } = await get('/service-health')

      expect(statusCode).toBe(statusCodes.ok)
      expect($('title').text()).toContain('Service health |')
      expect(tableRows($)).toEqual([
        ['Trade Gateway', 'Checking', '', 'Waiting for a response'],
        ['Trade Gateway Publisher', 'Checking', '', 'Waiting for a response']
      ])
      expect($('[data-service-health-banner]').attr('hidden')).toBeDefined()
      expect($('[data-testid="checked-at"]').text()).toContain(
        'Checking services'
      )
      expect($('noscript').text()).toContain('href="/service-health?wait=true"')
      expect(payload).toContain('<noscript>')
      // The checks start now, so the results are ready sooner when the browser asks.
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('Should show results that are already known', async () => {
      fetchMock.mockImplementation(healthyPublisherFailing)
      await getServicesHealth()

      const { $ } = await get('/service-health')

      expect(tableRows($)).toEqual([
        ['Trade Gateway', 'Healthy', expect.stringMatching(/ms$/), 'No issues'],
        [
          'Trade Gateway Publisher',
          'Unavailable',
          expect.stringMatching(/ms$/),
          'Failing: service-bus'
        ]
      ])
      expect($('[data-service-health-banner]').attr('hidden')).toBeUndefined()
      expect($('[data-service-health-summary]').text()).toBe(
        '1 service has problems'
      )
      expect($('[data-testid="checked-at"]').text()).toContain(
        'Last checked at'
      )
      expect($('noscript')).toHaveLength(0)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('Should wait for every result when asked, for browsers without JavaScript', async () => {
      fetchMock.mockImplementation(healthyPublisherFailing)

      const { $ } = await get('/service-health?wait=true')

      expect(tableRows($).map((row) => row[1])).toEqual([
        'Healthy',
        'Unavailable'
      ])
      expect($('[data-service-health-summary]').text()).toBe(
        '1 service has problems'
      )
    })

    test('Should not show a banner when everything is healthy', async () => {
      fetchMock.mockResolvedValue(mockResponse(200, { status: 'Healthy' }))

      const { $ } = await get('/service-health?wait=true')

      expect($('[data-service-health-banner]').attr('hidden')).toBeDefined()
    })

    test('Should escape service names', async () => {
      config.set('healthChecks.services', [
        { name: '<b>Bold</b>', url: 'https://bold.example/health' }
      ])
      fetchMock.mockReturnValue(new Promise(() => {}))

      const { payload } = await get('/service-health')

      expect(payload).toContain('&lt;b&gt;Bold&lt;/b&gt;')
      expect(payload).not.toContain('<b>Bold</b>')
    })

    test('Should say when no services are set up', async () => {
      config.set('healthChecks.services', [])

      const { $ } = await get('/service-health')

      expect($('main').text()).toContain('No services are set up to be checked')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('GET /service-health/services/{index}', () => {
    test('Should return the row for one service', async () => {
      fetchMock.mockImplementation(healthyPublisherFailing)

      const { result, statusCode, headers } = await server.inject({
        method: 'GET',
        url: '/service-health/services/1'
      })
      const $ = load(`<table>${result.rowHtml}</table>`)

      expect(statusCode).toBe(statusCodes.ok)
      expect(headers['cache-control']).toBe('no-store')
      expect(result).toMatchObject({
        index: 1,
        problem: true,
        checkedAt: expect.any(String),
        checkedAtText: expect.stringMatching(/^\d{2}:\d{2}:\d{2} on /)
      })
      expect($('tr').attr('data-status')).toBe('unhealthy')
      expect(tableRows($)).toEqual([
        [
          'Trade Gateway Publisher',
          'Unavailable',
          expect.stringMatching(/ms$/),
          'Failing: service-bus'
        ]
      ])
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    test('Should reuse the check the page started', async () => {
      fetchMock.mockImplementation(healthyPublisherFailing)

      await get('/service-health')
      await server.inject({ method: 'GET', url: '/service-health/services/0' })

      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('Should never send service URLs to the browser', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'))

      const { payload } = await server.inject({
        method: 'GET',
        url: '/service-health/services/0'
      })

      expect(payload).not.toContain('trade-gateway.example')
      expect(payload).toContain('Could not connect')
    })

    test.each([
      ['2', statusCodes.notFound],
      ['-1', statusCodes.badRequest],
      ['abc', statusCodes.badRequest]
    ])('Should reject index %s', async (index, expected) => {
      const { statusCode } = await server.inject({
        method: 'GET',
        url: `/service-health/services/${index}`
      })

      expect(statusCode).toBe(expected)
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })
})
