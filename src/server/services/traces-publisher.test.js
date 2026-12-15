import { config } from '#/config/config.js'
import {
  documentTypes,
  findDocumentType,
  syncDocument,
  syncOutcome
} from './traces-publisher.js'

const [ched, intra] = documentTypes

describe('#tracesPublisher', () => {
  const original = {
    url: config.get('tradeGatewayPublisher.url'),
    cdpEnvironment: config.get('cdpEnvironment')
  }
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    config.set(
      'tradeGatewayPublisher.url',
      'https://trade-gateway-publisher.{environment}.cdp-int.defra.cloud/'
    )
    config.set('cdpEnvironment', 'dev')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    config.set('tradeGatewayPublisher.url', original.url)
    config.set('cdpEnvironment', original.cdpEnvironment)
  })

  describe('#findDocumentType', () => {
    test.each([
      ['CHEDP.GB.2025.1234567', 'CHED'],
      ['CHEDA.GB.2025.1234567', 'CHED'],
      ['CHEDPP.GB.2025.1234567', 'CHED'],
      ['  chedd.gb.2025.1234567 ', 'CHED'],
      ['INTRA.EU.XI.2026.0000001', 'INTRA'],
      ['ITAHC.GB.2025.1234567', 'ITAHC'],
      ['itahc.gb.2025.1234567', 'ITAHC']
    ])('%s is a %s', (reference, expected) => {
      expect(findDocumentType(reference)?.name).toBe(expected)
    })

    test.each(['', 'GBCHD2025.1234567', 'XCHEDP.GB.2025.1'])(
      '%j is not a known document type',
      (reference) => {
        expect(findDocumentType(reference)).toBeUndefined()
      }
    )
  })

  describe('#syncDocument', () => {
    test('Should call the CHED job on the publisher with the trace header and a timeout', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200 })

      const outcome = await syncDocument(ched, 'CHEDP.GB.2025.1234567')

      expect(outcome).toBe(syncOutcome.accepted)
      expect(fetchMock).toHaveBeenCalledWith(
        'https://trade-gateway-publisher.dev.cdp-int.defra.cloud/ched/CHEDP.GB.2025.1234567',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
    })

    test('Should call the ITAHC endpoint for an INTRA', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200 })

      await syncDocument(intra, 'INTRA.EU.XI.2026.0000001')

      expect(fetchMock.mock.calls[0][0]).toBe(
        'https://trade-gateway-publisher.dev.cdp-int.defra.cloud/itahc/INTRA.EU.XI.2026.0000001'
      )
    })

    test('Should report a document the publisher cannot find', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 404 })

      expect(await syncDocument(ched, 'CHEDP.GB.2025.1')).toBe(
        syncOutcome.notFound
      )
    })

    test('Should report an error response as failed', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve('{"title":"Error retrieving ched"}')
      })

      expect(await syncDocument(ched, 'CHEDP.GB.2025.1')).toBe(
        syncOutcome.failed
      )
    })

    test('Should report a timeout or connection error as failed', async () => {
      const timeout = new Error('timed out')
      timeout.name = 'TimeoutError'
      fetchMock.mockRejectedValueOnce(timeout)
      fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))

      expect(await syncDocument(ched, 'CHEDP.GB.2025.1')).toBe(
        syncOutcome.failed
      )
      expect(await syncDocument(ched, 'CHEDP.GB.2025.1')).toBe(
        syncOutcome.failed
      )
    })
  })
})
