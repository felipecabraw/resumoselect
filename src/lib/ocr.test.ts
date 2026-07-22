import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  let logger: ((message: { status: string; progress: number }) => void) | undefined
  const recognize = vi.fn(async () => {
    logger?.({ status: 'recognizing text', progress: 0.5 })
    return { data: { text: '  Texto jurídico reconhecido.\n  ' } }
  })
  const terminate = vi.fn(async () => undefined)
  const createWorker = vi.fn(async (
    _language: unknown,
    _oem: unknown,
    options: { logger: (message: { status: string; progress: number }) => void },
  ) => {
    logger = options.logger
    logger({ status: 'loading tesseract core', progress: 1 })
    return { recognize, terminate }
  })

  return { createWorker, recognize, terminate }
})

vi.mock('tesseract.js', () => ({
  createWorker: mocks.createWorker,
  OEM: { LSTM_ONLY: 1 },
}))

import { recognizeImageText } from './ocr'

describe('local OCR', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new Uint8Array([31, 139, 8, 0]).buffer,
    })))
  })

  it('rejects invalid input without loading the OCR engine', async () => {
    await expect(recognizeImageText('https://example.com/image.png')).rejects.toThrow('inválida')
    expect(mocks.createWorker).not.toHaveBeenCalled()
  })

  it('recognizes and trims text, reports progress and reuses the worker', async () => {
    const progress: number[] = []
    const image = 'data:image/png;base64,aW1hZ2Vt'

    await expect(recognizeImageText(image, (percent) => progress.push(percent))).resolves.toBe(
      'Texto jurídico reconhecido.',
    )
    await expect(recognizeImageText(image)).resolves.toBe('Texto jurídico reconhecido.')

    expect(mocks.createWorker).toHaveBeenCalledTimes(1)
    expect(mocks.recognize).toHaveBeenCalledTimes(2)
    expect(progress[0]).toBe(0)
    expect(progress).toContain(80)
    expect(progress.at(-1)).toBe(100)
  })
})
