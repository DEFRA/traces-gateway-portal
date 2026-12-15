# traces-gateway-portal

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_traces-gateway-portal&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_traces-gateway-portal)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_traces-gateway-portal&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_traces-gateway-portal)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_traces-gateway-portal&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_traces-gateway-portal)

Core delivery platform Node.js Frontend Template.

- [Requirements](#requirements)
  - [Node.js](#nodejs)
- [Server-side Caching](#server-side-caching)
- [Redis](#redis)
- [Code structure](#code-structure)
- [Dashboard pages](#dashboard-pages)
  - [Service health checks](#service-health-checks)
  - [Synchronising a TRACES document](#synchronising-a-traces-document)
- [Local Development](#local-development)
  - [Setup](#setup)
  - [Development](#development)
  - [Running against trade-gateway-local-environment](#running-against-trade-gateway-local-environment)
  - [Production](#production)
  - [Npm scripts](#npm-scripts)
  - [Update dependencies](#update-dependencies)
  - [Formatting](#formatting)
    - [Windows prettier issue](#windows-prettier-issue)
- [Docker](#docker)
  - [Development image](#development-image)
  - [Production image](#production-image)
  - [Docker Compose](#docker-compose)
  - [Dependabot](#dependabot)
  - [SonarCloud](#sonarcloud)
- [Licence](#licence)
  - [About the licence](#about-the-licence)

## Requirements

### Node.js

Please install Node Version Manager [nvm](https://github.com/creationix/nvm)

To use the correct version of Node.js for this application, via nvm:

```bash
cd traces-gateway-portal
nvm use
```

## Server-side Caching

We use Catbox for server-side caching. By default the service will use CatboxRedis when deployed and CatboxMemory for
local development.
You can override the default behaviour by setting the `SESSION_CACHE_ENGINE` environment variable to either `redis` or
`memory`.

Please note: CatboxMemory (`memory`) is _not_ suitable for production use! The cache will not be shared between each
instance of the service and it will not persist between restarts.

## Redis

Redis is an in-memory key-value store. Every instance of a service has access to the same Redis key-value store similar
to how services might have a database (or MongoDB). All frontend services are given access to a namespaced prefixed that
matches the service name. e.g. `my-service` will have access to everything in Redis that is prefixed with `my-service`.

If your service does not require a session cache to be shared between instances or if you don't require Redis, you can
disable setting `SESSION_CACHE_ENGINE=false` or changing the default value in `src/config/index.js`.

## Code structure

| Folder                      | What goes in it                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `src/server/routes`         | Routes, controllers and views, one folder per page                                 |
| `src/server/services`       | What the portal does: calling trade-gateway-publisher to sync documents            |
| `src/server/common/helpers` | Generic helpers that know nothing about the portal's features, for example logging |

## Dashboard pages

| Page            | Path               |
| --------------- | ------------------ |
| Home            | `/`                |
| Service health  | `/service-health`  |
| Latest activity | `/latest-activity` |
| TRACES          | `/traces`          |

`/health` is the platform health check for this service and must not be removed.

### Service health checks

The Service health page calls each configured service's health endpoint from the server, in parallel, and shows its
status. Service URLs and error details are only logged; the browser just sees the display name and status. The
services are set in [src/config/config.js](src/config/config.js) (`healthChecks.services`) and default to:

| Name                    | URL                                                                            |
| ----------------------- | ------------------------------------------------------------------------------ |
| Trade Gateway           | `https://trade-gateway.{environment}.cdp-int.defra.cloud/health/all`           |
| Trade Gateway Publisher | `https://trade-gateway-publisher.{environment}.cdp-int.defra.cloud/health/all` |

`{environment}` is replaced with the `ENVIRONMENT` variable that CDP sets (`dev`, `test`, `prod` and so on).

To change or add services, set `HEALTH_CHECKS_SERVICES` to a JSON list of `name` and `url`. The app won't start if
the list is invalid.

```bash
HEALTH_CHECKS_SERVICES='[
  { "name": "Trade Gateway", "url": "https://trade-gateway.{environment}.cdp-int.defra.cloud/health/all" },
  { "name": "Another service", "url": "https://another-service.{environment}.cdp-int.defra.cloud/health" }
]'
```

| Setting                               | Default | Purpose                                                                |
| ------------------------------------- | ------- | ---------------------------------------------------------------------- |
| `HEALTH_CHECKS_TIMEOUT_MS`            | `5000`  | How long to wait for each service                                      |
| `HEALTH_CHECKS_DEGRADED_THRESHOLD_MS` | `1000`  | Healthy responses slower than this show as degraded                    |
| `HEALTH_CHECKS_CACHE_TTL_MS`          | `20000` | How long results are reused before checking again (`0` turns this off) |

How a response is read:

- A non-2xx response shows as unavailable.
- A 2xx response is healthy unless the body says otherwise: plain text (`Healthy`, `Degraded`, `Unhealthy`) or JSON
  with a `status` property, as ASP.NET Core health checks return.
- If the JSON has `results` (as trade-gateway-publisher's `/health/all` does) or `entries`, the page names the
  dependencies that aren't healthy, for example "Degraded: service-bus".
- No response within the timeout, or a connection error, shows as unavailable.

The `x-cdp-request-id` header is passed on to the services, so requests can be traced across them.

When running locally with `npm run dev`, the services point at fake endpoints under `/dev/fake-services`, which are
only registered in development.

### Latest activity

The Latest activity page shows the response from `GET {publisher}/health/activity`: when trade-gateway-publisher last
polled TRACES for each data type, and when it last published to each queue or topic. It uses
`TRADE_GATEWAY_PUBLISHER_URL` (below) and waits for `HEALTH_CHECKS_TIMEOUT_MS`. If the activity can't be retrieved, the
page says so and the reason is logged.

### Synchronising a TRACES document

The TRACES page asks trade-gateway-publisher to retrieve one document from TRACES and publish it again. The endpoint is
chosen from the start of the reference:

| Reference starts with                          | Endpoint called              |
| ---------------------------------------------- | ---------------------------- |
| `CHED` (covers CHEDA, CHEDD, CHEDP and CHEDPP) | `GET {publisher}/ched/{id}`  |
| `INTRA` or `ITAHC`                             | `GET {publisher}/itahc/{id}` |

The reference is trimmed and upper-cased first. To support another document type, add it to `documentTypes` in
[traces-publisher.js](src/server/services/traces-publisher.js).

| Setting                              | Default                                                             | Purpose                             |
| ------------------------------------ | ------------------------------------------------------------------- | ----------------------------------- |
| `TRADE_GATEWAY_PUBLISHER_URL`        | `https://trade-gateway-publisher.{environment}.cdp-int.defra.cloud` | Base URL of trade-gateway-publisher |
| `TRADE_GATEWAY_PUBLISHER_TIMEOUT_MS` | `30000`                                                             | How long to wait for the publisher  |

When running locally with `npm run dev`, this calls the publisher in
[trade-gateway-local-environment](#running-against-trade-gateway-local-environment).

## Proxy

We are using forward-proxy which is set up by default. Services are automatically configured with the proxy environment variables when deployed.

Node.js 24 uses these variables to route outbound HTTP(S) requests through the proxy:

NODE_USE_ENV_PROXY=1
HTTPS_PROXY=...
NO_PROXY=...

No additional proxy configuration is required in the service.

## Local Development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

Install git hooks (optional)

```bash
npm run git:hooks
```

### Development

To run the application in `development` mode run:

```bash
npm run dev
```

In development the portal runs on <http://localhost:3001>, because port 3000 is taken by the TRACES NT stub in
trade-gateway-local-environment.

### Running against trade-gateway-local-environment

In development the TRACES and Latest activity pages call the publisher that
[trade-gateway-local-environment](https://github.com/DEFRA/trade-gateway-local-environment) starts, at
<http://localhost:8085>. Start the local environment, then the portal:

```bash
cd ../trade-gateway-local-environment
docker compose up -d
cd ../traces-gateway-portal
npm run dev
```

To point at something else, set `TRADE_GATEWAY_PUBLISHER_URL` in a `.env` file, which `npm run dev` reads.

### Production

To mimic the application running in `production` mode locally run:

```bash
npm start
```

### Npm scripts

All available Npm scripts can be seen in [package.json](./package.json)
To view them in your command line run:

```bash
npm run
```

### Update dependencies

To update dependencies use [npm-check-updates](https://github.com/raineorshine/npm-check-updates):

> The following script is a good start. Check out all the options on
> the [npm-check-updates](https://github.com/raineorshine/npm-check-updates)

```bash
ncu --interactive --format group
```

### Formatting

#### Windows prettier issue

If you are having issues with formatting of line breaks on Windows update your global git config by running:

```bash
git config --global core.autocrlf false
```

## Docker

### Development image

> [!TIP]
> For Apple Silicon users, you may need to add `--platform linux/amd64` to the `docker run` command to ensure
> compatibility fEx: `docker build --platform=linux/arm64 --no-cache --tag traces-gateway-portal`

Build:

```bash
docker build --target development --no-cache --tag traces-gateway-portal:development .
```

Run:

```bash
docker run -p 3000:3000 traces-gateway-portal:development
```

### Production image

Build:

```bash
docker build --no-cache --tag traces-gateway-portal .
```

Run:

```bash
docker run -p 3000:3000 traces-gateway-portal
```

### Docker Compose

A local environment with:

- Floci (replacing Localstack) for AWS services (S3, SQS)
- Redis
- MongoDB
- This service.
- A commented out backend example.

```bash
docker compose up --build -d
```

### Dependabot

We have added an example dependabot configuration file to the repository. You can enable it by renaming
the [.github/example.dependabot.yml](.github/example.dependabot.yml) to `.github/dependabot.yml`

### SonarCloud

Instructions for setting up SonarCloud can be found in [sonar-project.properties](./sonar-project.properties).

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable
information providers in the public sector to license the use and re-use of their information under a common open
licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.
