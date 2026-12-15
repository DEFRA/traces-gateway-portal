import { tracesController, tracesSyncController } from './controller.js'

/**
 * Sets up the TRACES page, which asks trade-gateway-publisher to synchronise a single document.
 * These routes are registered in src/server/plugins/router.js.
 */
export const traces = {
  plugin: {
    name: 'traces',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: '/traces',
          ...tracesController
        },
        {
          method: 'POST',
          path: '/traces',
          ...tracesSyncController
        }
      ])
    }
  }
}
