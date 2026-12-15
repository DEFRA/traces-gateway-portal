/**
 * Items for the GOV.UK service navigation. The service name links to the home page, so it isn't listed here.
 */
export function buildNavigation(request) {
  return [
    {
      text: 'Service health',
      href: '/service-health',
      current: isCurrent(request, '/service-health')
    },
    {
      text: 'Latest activity',
      href: '/latest-activity',
      current: isCurrent(request, '/latest-activity')
    },
    {
      text: 'TRACES',
      href: '/traces',
      current: isCurrent(request, '/traces')
    }
  ]
}

function isCurrent(request, href) {
  const path = request?.path ?? ''
  return path === href || path.startsWith(`${href}/`)
}
