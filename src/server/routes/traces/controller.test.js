import { load } from 'cheerio'

import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('#tracesController', () => {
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
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    config.set(
      'tradeGatewayPublisher.url',
      'https://trade-gateway-publisher.example'
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    config.set('tradeGatewayPublisher.url', originalUrl)
  })

  /** Loads the form to get a CSRF token and its cookie, as a browser would. */
  async function getForm(cookie) {
    const response = await server.inject({
      method: 'GET',
      url: '/traces',
      headers: cookie ? { cookie } : {}
    })
    const $ = load(response.result)
    const cookies = [cookie, ...[response.headers['set-cookie'] ?? []].flat()]
      .filter(Boolean)
      .map((value) => value.split(';')[0])
      .join('; ')

    return { $, response, cookie: cookies, crumb: $('[name="crumb"]').val() }
  }

  async function submit(reference) {
    const { cookie, crumb } = await getForm()
    const response = await server.inject({
      method: 'POST',
      url: '/traces',
      headers: { cookie },
      payload: { crumb, reference }
    })

    return { response, cookie, $: load(response.result ?? '') }
  }

  test('Should show the form', async () => {
    const { $, response } = await getForm()

    expect(response.statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toContain('TRACES |')
    expect($('h1').text().trim()).toBe('TRACES')
    expect($('label[for="reference"]').text().trim()).toBe('Reference')
    expect($('main button').text().trim()).toBe('Retrieve')
    expect(
      $('.govuk-service-navigation__item--active').text().trim()
    ).toContain('TRACES')
  })

  test.each([
    ['CHEDP.GB.2025.1234567', 'ched/CHEDP.GB.2025.1234567', 'CHED'],
    ['INTRA.EU.XI.2026.0000001', 'itahc/INTRA.EU.XI.2026.0000001', 'INTRA'],
    ['itahc.gb.2025.1234567', 'itahc/ITAHC.GB.2025.1234567', 'ITAHC']
  ])(
    'Should send %s to %s and say it was accepted',
    async (reference, path, documentType) => {
      const { response, cookie } = await submit(reference)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/traces')
      expect(fetchMock.mock.calls[0][0]).toBe(
        `https://trade-gateway-publisher.example/${path}`
      )

      const { $ } = await getForm(
        [cookie, ...[response.headers['set-cookie'] ?? []].flat()]
          .map((value) => value.split(';')[0])
          .join('; ')
      )
      const banner = $('.govuk-notification-banner--success').text()

      expect(banner).toContain('Request accepted')
      expect(banner).toContain(
        `${documentType} ${reference.toUpperCase()} will be retrieved from TRACES`
      )
    }
  )

  test.each([
    ['', 'Enter a reference'],
    [
      'GB.2025.1234567',
      'Enter a reference that starts with CHED, INTRA or ITAHC'
    ],
    [
      'CHEDP/../health',
      'Reference must only include letters, numbers, full stops, hyphens and underscores'
    ],
    [`CHEDP.${'1'.repeat(50)}`, 'Reference must be 50 characters or fewer']
  ])('Should reject %j', async (reference, message) => {
    const { response, $ } = await submit(reference)

    expect(response.statusCode).toBe(statusCodes.badRequest)
    expect($('title').text()).toContain('Error: TRACES |')
    expect($('.govuk-error-summary').text()).toContain(message)
    expect($('#reference-error').text()).toContain(message)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('Should say when TRACES has no such document', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 })

    const { $ } = await submit('CHEDP.GB.2025.1234567')

    expect($('.govuk-error-summary').text()).toContain(
      'No CHED with reference CHEDP.GB.2025.1234567 was found in TRACES'
    )
    expect($('#reference').val()).toBe('CHEDP.GB.2025.1234567')
  })

  test('Should say when the request could not be sent, without showing the URL', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const { $, response } = await submit('CHEDP.GB.2025.1234567')

    expect($('.govuk-error-summary').text()).toContain(
      'The request could not be sent to Trade Gateway Publisher. Try again later.'
    )
    expect(response.result).not.toContain('trade-gateway-publisher.example')
  })

  test('Should refuse a submission without a CSRF token', async () => {
    const response = await server.inject({
      method: 'POST',
      url: '/traces',
      payload: { reference: 'CHEDP.GB.2025.1234567' }
    })

    expect(response.statusCode).toBe(statusCodes.forbidden)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
