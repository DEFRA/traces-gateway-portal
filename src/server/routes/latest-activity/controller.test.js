import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('#latestActivityController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should show the Latest activity page', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/latest-activity'
    })
    const $ = load(result)

    expect(statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toContain('Latest activity |')
    expect($('h1').text().trim()).toBe('Latest activity')
    expect(
      $('.govuk-service-navigation__item--active').text().trim()
    ).toContain('Latest activity')
  })
})
