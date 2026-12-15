import { buildNavigation } from './build-navigation.js'

function mockRequest(options) {
  return { ...options }
}

describe('#buildNavigation', () => {
  test('Should provide expected navigation details', () => {
    expect(
      buildNavigation(mockRequest({ path: '/non-existent-path' }))
    ).toEqual([
      {
        current: false,
        text: 'Service health',
        href: '/service-health'
      },
      {
        current: false,
        text: 'Latest activity',
        href: '/latest-activity'
      },
      {
        current: false,
        text: 'TRACES',
        href: '/traces'
      }
    ])
  })

  test('Should highlight the current page', () => {
    expect(buildNavigation(mockRequest({ path: '/service-health' }))).toEqual([
      {
        current: true,
        text: 'Service health',
        href: '/service-health'
      },
      {
        current: false,
        text: 'Latest activity',
        href: '/latest-activity'
      },
      {
        current: false,
        text: 'TRACES',
        href: '/traces'
      }
    ])
  })

  test('Should highlight a section for pages below it', () => {
    const navigation = buildNavigation(
      mockRequest({ path: '/latest-activity/123' })
    )

    expect(navigation.map((item) => item.current)).toEqual([false, true, false])
  })

  test('Should not highlight anything on the home page', () => {
    const navigation = buildNavigation(mockRequest({ path: '/' }))

    expect(navigation.every((item) => !item.current)).toBe(true)
  })
})
