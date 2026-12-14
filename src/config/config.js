import convict from 'convict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import convictFormatWithValidator from 'convict-format-with-validator'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const fourHoursMs = 14400000
const oneWeekMs = 604800000

const isProduction = process.env.NODE_ENV === 'production'
const isTest = process.env.NODE_ENV === 'test'
const isDevelopment = process.env.NODE_ENV === 'development'

convict.addFormats(convictFormatWithValidator)

/**
 * A list of services to show on the Service health page: [{ "name": "...", "url": "..." }].
 * Can be set as JSON in an environment variable. "{environment}" in a URL is replaced with the CDP environment.
 */
convict.addFormat({
  name: 'health-check-services',
  validate(services) {
    if (!Array.isArray(services)) {
      throw new TypeError('must be an array of { name, url } objects')
    }

    services.forEach((service, index) => {
      if (typeof service?.name !== 'string' || service.name.trim() === '') {
        throw new TypeError(`entry ${index} must have a name`)
      }

      if (
        typeof service.url !== 'string' ||
        !/^https?:\/\/\S+$/i.test(service.url)
      ) {
        throw new TypeError(`entry ${index} must have an http(s) url`)
      }
    })
  },
  coerce(value) {
    return typeof value === 'string' ? JSON.parse(value) : value
  }
})

/**
 * In development (npm run dev) the services default to the ports that trade-gateway-local-environment publishes:
 * trade-gateway on 8080 and trade-gateway-publisher on 8085. Its trade-tracesnt-stub takes port 3000, so this
 * service listens on 3001 in development instead.
 */
const localEnvironment = {
  port: 3001,
  tradeGatewayUrl: 'http://localhost:8080',
  tradeGatewayPublisherUrl: 'http://localhost:8085'
}

const healthCheckServices = isDevelopment
  ? [
      {
        name: 'Trade Gateway',
        url: `${localEnvironment.tradeGatewayUrl}/health/all`
      },
      {
        name: 'Trade Gateway Publisher',
        url: `${localEnvironment.tradeGatewayPublisherUrl}/health/all`
      }
    ]
  : [
      {
        name: 'Trade Gateway',
        url: 'https://trade-gateway.{environment}.cdp-int.defra.cloud/health/all'
      },
      {
        name: 'Trade Gateway Publisher',
        url: 'https://trade-gateway-publisher.{environment}.cdp-int.defra.cloud/health/all'
      }
    ]

const tradeGatewayPublisherUrl = isDevelopment
  ? localEnvironment.tradeGatewayPublisherUrl
  : 'https://trade-gateway-publisher.{environment}.cdp-int.defra.cloud'

export const config = convict({
  serviceVersion: {
    doc: 'The service version, this variable is injected into your docker container in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'SERVICE_VERSION'
  },
  host: {
    doc: 'The IP address to bind',
    format: 'ipaddress',
    default: '0.0.0.0',
    env: 'HOST'
  },
  port: {
    doc: 'The port to bind. 3001 in development, so it can run alongside trade-gateway-local-environment.',
    format: 'port',
    default: isDevelopment ? localEnvironment.port : 3000,
    env: 'PORT'
  },
  staticCacheTimeout: {
    doc: 'Static cache timeout in milliseconds',
    format: Number,
    default: oneWeekMs,
    env: 'STATIC_CACHE_TIMEOUT'
  },
  serviceName: {
    doc: 'Applications Service Name',
    format: String,
    default: 'traces-gateway-portal'
  },
  serviceDisplayName: {
    doc: 'Service name shown to users, in the header and page titles',
    format: String,
    default: 'Traces Gateway Portal'
  },
  cdpEnvironment: {
    doc: 'The CDP environment the app is running in. With the value "local" the app is running locally.',
    format: [
      'local',
      'infra-dev',
      'management',
      'dev',
      'test',
      'perf-test',
      'ext-test',
      'prod'
    ],
    default: 'local',
    env: 'ENVIRONMENT'
  },
  root: {
    doc: 'Project root',
    format: String,
    default: path.resolve(dirname, '../..')
  },
  assetPath: {
    doc: 'Asset path',
    format: String,
    default: '/public',
    env: 'ASSET_PATH'
  },
  isProduction: {
    doc: 'If this application running in the production environment',
    format: Boolean,
    default: isProduction
  },
  isDevelopment: {
    doc: 'If this application running in the development environment',
    format: Boolean,
    default: isDevelopment
  },
  isTest: {
    doc: 'If this application running in the test environment',
    format: Boolean,
    default: isTest
  },
  log: {
    enabled: {
      doc: 'Is logging enabled',
      format: Boolean,
      default: process.env.NODE_ENV !== 'test',
      env: 'LOG_ENABLED'
    },
    level: {
      doc: 'Logging level',
      format: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
      env: 'LOG_LEVEL'
    },
    format: {
      doc: 'Format to output logs in.',
      format: ['ecs', 'pino-pretty'],
      default: isProduction ? 'ecs' : 'pino-pretty',
      env: 'LOG_FORMAT'
    },
    redact: {
      doc: 'Log paths to redact',
      format: Array,
      default: isProduction
        ? ['req.headers.authorization', 'req.headers.cookie', 'res.headers']
        : [],
      env: 'LOG_REDACT'
    }
  },
  httpProxy: {
    doc: 'HTTP Proxy',
    format: String,
    nullable: true,
    default: null,
    env: 'HTTP_PROXY'
  },
  isSecureContextEnabled: {
    doc: 'Enable Secure Context',
    format: Boolean,
    default: isProduction,
    env: 'ENABLE_SECURE_CONTEXT'
  },
  session: {
    cache: {
      engine: {
        doc: 'backend cache is written to',
        format: ['redis', 'memory'],
        default: isProduction ? 'redis' : 'memory',
        env: 'SESSION_CACHE_ENGINE'
      },
      name: {
        doc: 'server side session cache name',
        format: String,
        default: 'session',
        env: 'SESSION_CACHE_NAME'
      },
      ttl: {
        doc: 'server side session cache ttl',
        format: Number,
        default: fourHoursMs,
        env: 'SESSION_CACHE_TTL'
      }
    },
    cookie: {
      ttl: {
        doc: 'Session cookie ttl',
        format: Number,
        default: fourHoursMs,
        env: 'SESSION_COOKIE_TTL'
      },
      password: {
        doc: 'session cookie password',
        format: String,
        default: 'the-password-must-be-at-least-32-characters-long',
        env: 'SESSION_COOKIE_PASSWORD',
        sensitive: true
      },
      secure: {
        doc: 'set secure flag on cookie',
        format: Boolean,
        default: isProduction,
        env: 'SESSION_COOKIE_SECURE'
      }
    }
  },
  redis: {
    host: {
      doc: 'Redis cache host',
      format: String,
      default: '127.0.0.1',
      env: 'REDIS_HOST'
    },
    username: {
      doc: 'Redis cache username',
      format: String,
      default: '',
      env: 'REDIS_USERNAME'
    },
    password: {
      doc: 'Redis cache password',
      format: '*',
      default: '',
      sensitive: true,
      env: 'REDIS_PASSWORD'
    },
    keyPrefix: {
      doc: 'Redis cache key prefix name used to isolate the cached results across multiple clients',
      format: String,
      default: 'traces-gateway-portal:',
      env: 'REDIS_KEY_PREFIX'
    },
    useSingleInstanceCache: {
      doc: 'Connect to a single instance of redis instead of a cluster.',
      format: Boolean,
      default: !isProduction,
      env: 'USE_SINGLE_INSTANCE_CACHE'
    },
    useTLS: {
      doc: 'Connect to redis using TLS',
      format: Boolean,
      default: isProduction,
      env: 'REDIS_TLS'
    }
  },
  nunjucks: {
    watch: {
      doc: 'Reload templates when they are changed.',
      format: Boolean,
      default: isDevelopment
    },
    noCache: {
      doc: 'Use a cache and recompile templates each time',
      format: Boolean,
      default: isDevelopment
    }
  },
  healthChecks: {
    services: {
      doc: 'Services shown on the Service health page, as JSON: [{ "name": "Display name", "url": "https://..." }]',
      format: 'health-check-services',
      default: healthCheckServices,
      env: 'HEALTH_CHECKS_SERVICES'
    },
    timeoutMs: {
      doc: 'How long to wait for each service before showing it as unavailable',
      format: 'nat',
      default: 60000,
      env: 'HEALTH_CHECKS_TIMEOUT_MS'
    },
    degradedThresholdMs: {
      doc: 'A healthy response slower than this is shown as degraded',
      format: 'nat',
      default: 1000,
      env: 'HEALTH_CHECKS_DEGRADED_THRESHOLD_MS'
    },
    cacheTtlMs: {
      doc: 'How long results are reused before the services are checked again. 0 turns caching off.',
      format: 'nat',
      default: 20000,
      env: 'HEALTH_CHECKS_CACHE_TTL_MS'
    }
  },
  tradeGatewayPublisher: {
    url: {
      doc: 'Base URL of trade-gateway-publisher, used to synchronise TRACES documents. "{environment}" is replaced with the CDP environment.',
      format(value) {
        if (typeof value !== 'string' || !/^https?:\/\/\S+$/i.test(value)) {
          throw new TypeError('must be an http(s) URL')
        }
      },
      default: tradeGatewayPublisherUrl,
      env: 'TRADE_GATEWAY_PUBLISHER_URL'
    },
    timeoutMs: {
      doc: 'How long to wait for trade-gateway-publisher to accept a synchronise request',
      format: 'nat',
      default: 30000,
      env: 'TRADE_GATEWAY_PUBLISHER_TIMEOUT_MS'
    }
  },
  tracing: {
    header: {
      doc: 'Which header to track',
      format: String,
      default: 'x-cdp-request-id',
      env: 'TRACING_HEADER'
    }
  },
  cookieConsent: {
    name: {
      doc: 'Name of cookie that stores the user consent preference',
      format: String,
      default: `${encodeURIComponent('traces-gateway-portal')}_policy`
    },
    policy: {
      clearInvalid: {
        doc: 'Clear the cookie if it fails validation (e.g. bad JSON)',
        format: Boolean,
        default: true
      },
      encoding: {
        doc: 'Hapi cookie encoding — base64json automatically serialises objects',
        format: String,
        default: 'base64json'
      },
      isSameSite: {
        doc: 'SameSite attribute — Lax allows the cookie on top-level navigations',
        format: String,
        default: 'Lax'
      },
      isSecure: {
        doc: 'Secure flag — only send cookie over HTTPS in production',
        format: Boolean,
        default: isProduction
      }
    },
    config: {
      ttl: {
        doc: 'Cookie time-to-live in milliseconds (1 year)',
        format: 'nat',
        default: 1000 * 60 * 60 * 24 * 365
      }
    }
  },
  googleAnalytics: {
    googleTagManagerKey: {
      doc: 'Google Tag Manager container ID (e.g. GTM-XXXXXXXX)',
      format: String,
      default: '',
      env: 'GOOGLE_TAG_MANAGER_KEY'
    }
  }
})

config.validate({ allowed: 'strict' })
