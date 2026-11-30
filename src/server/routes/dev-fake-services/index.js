/**
 * Fake health endpoints so the Service health page has something to call when running locally.
 * The default healthChecks.services config points here in development. Only registered in development.
 * Responses follow trade-gateway-publisher's /health/all format.
 */
export const devFakeServices = {
  plugin: {
    name: 'dev-fake-services',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: '/dev/fake-services/trade-gateway/health/all',
          handler: () => ({
            status: 'Healthy',
            results: {
              mongo: { status: 'Healthy' },
              'traces-nt': { status: 'Healthy' }
            }
          })
        },
        {
          method: 'GET',
          path: '/dev/fake-services/trade-gateway-publisher/health/all',
          handler: () => ({
            status: 'Degraded',
            results: {
              mongo: { status: 'Healthy' },
              'service-bus': {
                status: 'Degraded',
                description: 'Topic is slow to respond'
              }
            }
          })
        }
      ])
    }
  }
}
