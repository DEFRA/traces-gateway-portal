import { load } from 'cheerio'

import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const activity = {
  polling: [
    {
      dataType: 'CHED',
      lastPolledAt: '2026-11-30T13:05:00Z',
      lastRetrievedAt: '2026-11-30T13:04:00Z',
      lastFailedAt: '2026-11-30T13:03:00Z'
    },
    {
      dataType: 'ITAHC',
      lastPolledAt: '2026-11-30T13:05:00Z',
      lastRetrievedAt: null,
      lastFailedAt: null
    }
  ],
  publishing: [
    {
      name: 'CHED updates',
      queueOrTopicName: 'traces-ched',
      transport: 'asb',
      lastPublishedAt: '2026-11-30T13:05:00Z',
      lastFailedAt: null
    }
  ]
}

describe('#latestActivityController', () => {
  const originalUrl = config.get('tradeGatewayPublisher.url')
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
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    config.set(
      'tradeGatewayPublisher.url',
      'https://trade-gateway-publisher.example/'
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    config.set('tradeGatewayPublisher.url', originalUrl)
  })

  async function getPage() {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/latest-activity'
    })
    return { $: load(result), result, statusCode }
  }

  function getRows($, table) {
    return $(`[data-testid="${table}"] tbody tr`)
      .toArray()
      .map((row) =>
        $(row)
          .find('th, td')
          .toArray()
          .map((cell) => $(cell).text().trim())
      )
  }

  test('Should show the polling and publishing activity', async () => {
    fetchMock.mockResolvedValue(Response.json(activity))

    const { $, statusCode } = await getPage()

    expect(fetchMock).toHaveBeenCalledWith(
      'https://trade-gateway-publisher.example/health/activity',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toContain('Latest activity |')
    expect($('h1').text().trim()).toBe('Latest activity')
    expect(
      $('.govuk-service-navigation__item--active').text().trim()
    ).toContain('Latest activity')
    expect(getRows($, 'polling')).toEqual([
      [
        'CHED',
        '30 Nov 2026, 13:05:00',
        '30 Nov 2026, 13:04:00',
        '30 Nov 2026, 13:03:00'
      ],
      ['ITAHC', '30 Nov 2026, 13:05:00', 'None recorded', 'None recorded']
    ])
    expect(getRows($, 'publishing')).toEqual([
      [
        'CHED updates',
        'traces-ched',
        'ASB',
        '30 Nov 2026, 13:05:00',
        'None recorded'
      ]
    ])
  })

  test('Should say when there is no activity yet', async () => {
    fetchMock.mockResolvedValue(Response.json({ polling: [], publishing: [] }))

    const { $ } = await getPage()

    expect($('main').text()).toContain('no polling activity to show yet')
    expect($('main').text()).toContain('no publishing activity to show yet')
  })

  test.each([
    ['an error', () => Promise.resolve(new Response('', { status: 404 }))],
    ['an unexpected body', () => Promise.resolve(Response.json({}))],
    ['invalid JSON', () => Promise.resolve(new Response('<html>'))],
    ['no connection', () => Promise.reject(new TypeError('fetch failed'))],
    [
      'a timeout',
      () => Promise.reject(new DOMException('timed out', 'TimeoutError'))
    ]
  ])(
    'Should say the activity is unavailable after %s',
    async (_name, respond) => {
      fetchMock.mockImplementation(respond)

      const { $, result, statusCode } = await getPage()

      expect(statusCode).toBe(statusCodes.ok)
      expect($('.govuk-inset-text').text()).toContain(
        'could not be retrieved from Trade Gateway Publisher'
      )
      expect(result).not.toContain('trade-gateway-publisher.example')
    }
  )
})
