describe('#config healthChecks.services', () => {
  afterEach(() => {
    delete process.env.HEALTH_CHECKS_SERVICES
    vi.resetModules()
  })

  async function loadConfig() {
    vi.resetModules()
    return (await import('./config.js')).config
  }

  test('Should default to Trade Gateway and Trade Gateway Publisher', async () => {
    const config = await loadConfig()

    expect(config.get('healthChecks.services')).toEqual([
      {
        name: 'Trade Gateway',
        url: 'https://trade-gateway.{environment}.cdp-int.defra.cloud/health/all'
      },
      {
        name: 'Trade Gateway Publisher',
        url: 'https://trade-gateway-publisher.{environment}.cdp-int.defra.cloud/health/all'
      }
    ])
  })

  test('Should read a list of services from HEALTH_CHECKS_SERVICES', async () => {
    process.env.HEALTH_CHECKS_SERVICES = JSON.stringify([
      { name: 'Another service', url: 'https://another.example/health' }
    ])

    const config = await loadConfig()

    expect(config.get('healthChecks.services')).toEqual([
      { name: 'Another service', url: 'https://another.example/health' }
    ])
  })

  test.each([
    ['not a list', { name: 'x', url: 'https://x.example' }],
    ['a missing name', [{ url: 'https://x.example' }]],
    ['a URL that is not http(s)', [{ name: 'x', url: 'ftp://x.example' }]]
  ])('Should reject %s', async (_, services) => {
    process.env.HEALTH_CHECKS_SERVICES = JSON.stringify(services)

    await expect(loadConfig()).rejects.toThrow('healthChecks.services')
  })
})
