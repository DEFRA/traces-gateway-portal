import inert from '@hapi/inert'

import { home } from '../routes/home/index.js'
import { serviceHealth } from '../routes/service-health/index.js'
import { latestActivity } from '../routes/latest-activity/index.js'
import { devFakeServices } from '../routes/dev-fake-services/index.js'
import { traces } from '../routes/traces/index.js'
import { health } from '../routes/health/index.js'
import { cookies } from '../routes/cookies/controller.js'
import { serveStaticFiles } from './serve-static-files.js'
import { config } from '#/config/config.js'

export const router = {
  plugin: {
    name: 'router',
    async register(server) {
      await server.register([inert])
      // Health-check route. Used by platform to check if service is running, do not remove!
      await server.register([health])
      // Cookie consent & policy page
      await server.register([cookies])

      // Application specific routes, add your own routes here
      await server.register([home, serviceHealth, latestActivity, traces])

      // Fake services for the Service health page to call locally. Never registered when deployed.
      if (config.get('isDevelopment')) {
        await server.register([devFakeServices])
      }

      // Static assets
      if (!config.get('isProduction') && !config.get('isTest')) {
        await (async () => {
          const createViteServer = (await import('vite')).createServer
          const vite = await createViteServer({
            server: { middlewareMode: true },
            appType: 'custom'
          })

          await server.register({
            plugin: (await import('@defra/hapi-connect')).default,
            options: {
              path: '/public',
              middleware: [vite.middlewares]
            }
          })
        })()
      } else {
        server.register(serveStaticFiles)
      }
    }
  }
}
