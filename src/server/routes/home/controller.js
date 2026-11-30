/**
 * The dashboard's landing page.
 */
export const homeController = {
  handler(_request, h) {
    return h.view('home/index', {
      pageTitle: 'Home'
    })
  }
}
