import { load } from 'cheerio'

import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { clearServicesHealthCache } from '#/server/common/helpers/service-health/service-health.js'

function mockResponse(status, body) {
  return { status, text: () => Promise.resolve(JSON.stringify(body)) }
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

  async function getPage() {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/service-health'
    })
    return { $: load(result), result, statusCode }
  }

  test('Should show each service and its status', async () => {
    fetchMock.mockImplementation((url) =>
      Promise.resolve(
        url.includes('publisher')
          ? mockResponse(503, {
              status: 'Unhealthy',
              results: { 'service-bus': { status: 'Unhealthy' } }
            })
          : mockResponse(200, { status: 'Healthy' })
      )
    )

    const { $, statusCode } = await getPage()
    const rows = $('tbody tr')
      .map((_, row) => [
        $(row)
          .find('th, td')
          .map((__, cell) => $(cell).text().trim())
          .get()
      ])
      .get()

    expect(statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toContain('Service health |')
    expect(rows).toEqual([
      ['Trade Gateway', 'Healthy', expect.stringMatching(/ms$/), 'No issues'],
      [
        'Trade Gateway Publisher',
        'Unavailable',
        expect.stringMatching(/ms$/),
        'Failing: service-bus'
      ]
    ])
    expect($('.govuk-notification-banner').text()).toContain(
      '1 service has problems'
    )
  })

  test('Should not show a banner when everything is healthy', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, { status: 'Healthy' }))

    const { $ } = await getPage()

    expect($('.govuk-notification-banner')).toHaveLength(0)
    expect($('[data-testid="checked-at"]').text()).toContain('Last checked at')
  })

  test('Should never send service URLs to the browser', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const { result } = await getPage()

    expect(result).not.toContain('trade-gateway.example')
    expect(result).toContain('Could not connect')
  })

  test('Should say when no services are set up', async () => {
    config.set('healthChecks.services', [])

    const { $ } = await getPage()

    expect($('main').text()).toContain('No services are set up to be checked')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
