import {
  getServicesHealth,
  healthStatus
} from '#/server/common/helpers/service-health/service-health.js'

const statusTags = {
  [healthStatus.healthy]: { text: 'Healthy', colour: 'green' },
  [healthStatus.degraded]: { text: 'Degraded', colour: 'yellow' },
  [healthStatus.unhealthy]: { text: 'Unavailable', colour: 'red' }
}

/**
 * Shows the health of each service in the healthChecks.services config.
 * The services are called from the server; only their display name and status reach the browser.
 */
export const serviceHealthController = {
  async handler(_request, h) {
    const services = await getServicesHealth()
    const withProblems = services.filter(
      (service) => service.status !== healthStatus.healthy
    ).length

    return h.view('service-health/index', {
      pageTitle: 'Service health',
      hasServices: services.length > 0,
      problemSummary: summariseProblems(withProblems),
      checkedAt: services
        .map((service) => service.checkedAt)
        .sort((a, b) => a - b)[0],
      rows: services.map(toTableRow)
    })
  }
}

function summariseProblems(count) {
  if (count === 0) {
    return null
  }

  return count === 1
    ? '1 service has problems'
    : `${count} services have problems`
}

function toTableRow(service) {
  const tag = statusTags[service.status]

  return [
    { text: service.name },
    {
      html: `<strong class="govuk-tag govuk-tag--${tag.colour}">${tag.text}</strong>`
    },
    {
      text:
        service.responseTimeMs === null
          ? 'Not available'
          : `${service.responseTimeMs.toLocaleString('en-GB')} ms`,
      format: 'numeric'
    },
    { text: service.description ?? 'No issues' }
  ]
}
