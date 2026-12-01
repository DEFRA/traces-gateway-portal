export const latestActivityController = {
  handler(_request, h) {
    return h.view('latest-activity/index', {
      pageTitle: 'Latest activity'
    })
  }
}
