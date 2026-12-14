import {
  serviceHealthController,
  serviceHealthResultController
} from './controller.js'

/**
 * Sets up the Service health page and the endpoint its script calls for each service's result.
 * These routes are registered in src/server/plugins/router.js.
 */
export const serviceHealth = {
  plugin: {
    name: 'service-health',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: '/service-health',
          ...serviceHealthController
        },
        {
          method: 'GET',
          path: '/service-health/services/{index}',
          ...serviceHealthResultController
        }
      ])
    }
  }
}
