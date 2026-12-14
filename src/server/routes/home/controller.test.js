import { load } from 'cheerio'

import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('#homeController', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should provide expected response', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/'
    })
    const $ = load(result)

    expect(result).toEqual(expect.stringContaining('Home |'))
    expect(statusCode).toBe(statusCodes.ok)
    expect($('h1').text().trim()).toBe('Traces Gateway Portal')
  })

  test('Should link to the dashboard pages', async () => {
    const { result } = await server.inject({ method: 'GET', url: '/' })
    const $ = load(result)
    const links = $('main a')
      .map((_, link) => $(link).attr('href'))
      .get()

    expect(links).toEqual(['/service-health', '/latest-activity', '/traces'])
  })
})
