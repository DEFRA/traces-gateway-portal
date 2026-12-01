import { latestActivityController } from './controller.js'

/**
 * Sets up the Latest activity page.
 * These routes are registered in src/server/plugins/router.js.
 */
export const latestActivity = {
  plugin: {
    name: 'latest-activity',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: '/latest-activity',
          ...latestActivityController
        }
      ])
    }
  }
}
