import { statusCodes } from '#/server/common/constants/status-codes.js'
import {
  documentTypes,
  findDocumentType,
  syncDocument,
  syncOutcome
} from '#/server/services/traces-publisher.js'

const pageTitle = 'TRACES'
const view = 'traces/index'
const acceptedFlashKey = 'tracesSyncAccepted'
const maxReferenceLength = 50
const allowedCharacters = /^[A-Z0-9._-]+$/i
const prefixList = new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(
  documentTypes.map((type) => type.prefix)
)

export const tracesController = {
  handler(request, h) {
    const [accepted] = request.yar.flash(acceptedFlashKey)

    return h.view(view, { pageTitle, accepted })
  }
}

export const tracesSyncController = {
  async handler(request, h) {
    const reference = String(request.payload?.reference ?? '')
      .trim()
      .toUpperCase()
    const documentType = findDocumentType(reference)
    const invalid = validate(reference, documentType)

    if (invalid) {
      return showError(h, reference, invalid, statusCodes.badRequest)
    }

    const outcome = await syncDocument(documentType, reference)

    if (outcome === syncOutcome.notFound) {
      return showError(
        h,
        reference,
        `No ${documentType.name} with reference ${reference} was found in TRACES`,
        statusCodes.ok
      )
    }

    if (outcome === syncOutcome.failed) {
      return showError(
        h,
        reference,
        'The request could not be sent to Trade Gateway Publisher. Try again later.',
        statusCodes.ok
      )
    }

    // Redirect so refreshing the page doesn't send the request again.
    request.yar.flash(acceptedFlashKey, {
      reference,
      documentType: documentType.name
    })
    return h.redirect('/traces')
  }
}

function validate(reference, documentType) {
  if (reference === '') {
    return 'Enter a reference'
  }

  if (reference.length > maxReferenceLength) {
    return `Reference must be ${maxReferenceLength} characters or fewer`
  }

  if (!allowedCharacters.test(reference)) {
    return 'Reference must only include letters, numbers, full stops, hyphens and underscores'
  }

  if (!documentType) {
    return `Enter a reference that starts with ${prefixList}`
  }

  return null
}

function showError(h, reference, message, statusCode) {
  return h
    .view(view, {
      pageTitle: `Error: ${pageTitle}`,
      reference,
      errorMessage: message,
      errorList: [{ text: message, href: '#reference' }]
    })
    .code(statusCode)
}
