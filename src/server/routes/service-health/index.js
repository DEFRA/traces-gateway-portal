import { serviceHealthController } from './controller.js'

/**
 * Sets up the Service health page.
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
        }
      ])
    }
  }
}
