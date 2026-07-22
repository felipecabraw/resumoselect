// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cropImageDataUrl, type CropRect } from './imageCrop'

const png = 'data:image/png;base64,iVBORw0KGgo='
const jpeg = 'data:image/jpeg;base64,/9j/'
const webp = 'data:image/webp;base64,UklGRgAAAABXRUJQ'

let imageSize = { width: 120, height: 80 }
let imageShouldFail = false
const drawImage = vi.fn()

class MockImage {
  decoding = ''
  naturalWidth = imageSize.width
  naturalHeight = imageSize.height
  onload: (() => void) | null = null
  onerror: (() => void) | null = null

  set src(_value: string) {
    queueMicrotask(() => {
      if (imageShouldFail) this.onerror?.()
      else this.onload?.()
    })
  }
}

describe('cropImageDataUrl', () => {
  beforeEach(() => {
    imageSize = { width: 120, height: 80 }
    imageShouldFail = false
    drawImage.mockClear()
    vi.stubGlobal('Image', MockImage)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
    } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,cmVjb3J0ZQ==')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each([png, jpeg, webp])('crops a supported image and returns PNG dimensions', async (source) => {
    const crop = { x: 10, y: 5, width: 40, height: 30 }

    await expect(cropImageDataUrl(source, crop)).resolves.toEqual({
      dataUrl: 'data:image/png;base64,cmVjb3J0ZQ==',
      width: 40,
      height: 30,
    })
    expect(drawImage).toHaveBeenCalledWith(expect.any(MockImage), 10, 5, 40, 30, 0, 0, 40, 30)
  })

  it.each<CropRect>([
    { x: -1, y: 0, width: 10, height: 10 },
    { x: 0, y: 0, width: 0, height: 10 },
    { x: 0.5, y: 0, width: 10, height: 10 },
    { x: 100, y: 70, width: 30, height: 20 },
  ])('rejects an unsafe or out-of-bounds crop: %o', async (crop) => {
    await expect(cropImageDataUrl(png, crop)).rejects.toThrow()
    expect(drawImage).not.toHaveBeenCalled()
  })

  it('rejects a MIME type that does not match the binary signature', async () => {
    await expect(cropImageDataUrl('data:image/jpeg;base64,iVBORw0KGgo=', {
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    })).rejects.toThrow('não corresponde')
  })

  it('rejects images that cannot be decoded', async () => {
    imageShouldFail = true
    await expect(cropImageDataUrl(png, { x: 0, y: 0, width: 10, height: 10 })).rejects.toThrow('decodificar')
  })
})
