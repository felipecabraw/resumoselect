export type CropRect = {
  x: number
  y: number
  width: number
  height: number
}

export type CroppedImage = {
  dataUrl: string
  width: number
  height: number
}

const maxImageDimension = 16_384
const maxImagePixels = 36_000_000
const maxEncodedImageBytes = 64 * 1024 * 1024

type SupportedMime = 'image/png' | 'image/jpeg' | 'image/webp'

function parseImageDataUrl(dataUrl: string): SupportedMime {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match) throw new Error('A imagem deve ser um data URL PNG, JPEG ou WebP em base64.')

  const mime = match[1] as SupportedMime
  const payload = match[2]
  if (payload.length % 4 !== 0 || payload.length > Math.ceil(maxEncodedImageBytes / 3) * 4) {
    throw new Error('Os dados da imagem são inválidos ou excedem o limite seguro.')
  }

  let header: Uint8Array
  try {
    const decoded = atob(payload.slice(0, 24))
    header = Uint8Array.from(decoded, (character) => character.charCodeAt(0))
  } catch {
    throw new Error('Os dados base64 da imagem são inválidos.')
  }

  const isPng = header.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    .every((value, index) => header[index] === value)
  const isJpeg = header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
  const isWebp = header.length >= 12
    && String.fromCharCode(...header.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...header.slice(8, 12)) === 'WEBP'

  if ((mime === 'image/png' && !isPng)
    || (mime === 'image/jpeg' && !isJpeg)
    || (mime === 'image/webp' && !isWebp)) {
    throw new Error('O conteúdo da imagem não corresponde ao formato informado.')
  }

  return mime
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    image.onload = () => {
      image.onload = null
      image.onerror = null
      resolve(image)
    }
    image.onerror = () => {
      image.onload = null
      image.onerror = null
      reject(new Error('Não foi possível decodificar a imagem para recorte.'))
    }
    image.src = dataUrl
  })
}

function validateDimensions(width: number, height: number) {
  if (!Number.isInteger(width)
    || !Number.isInteger(height)
    || width <= 0
    || height <= 0
    || width > maxImageDimension
    || height > maxImageDimension
    || width * height > maxImagePixels) {
    throw new Error('As dimensões da imagem excedem os limites seguros.')
  }
}

function validateCropRect(crop: CropRect, imageWidth: number, imageHeight: number) {
  const values = [crop.x, crop.y, crop.width, crop.height]
  if (!values.every(Number.isFinite) || !values.every(Number.isInteger)) {
    throw new Error('As coordenadas do recorte devem ser números inteiros em pixels.')
  }
  if (crop.x < 0 || crop.y < 0 || crop.width <= 0 || crop.height <= 0) {
    throw new Error('A área de recorte deve possuir origem e tamanho válidos.')
  }
  if (crop.x + crop.width > imageWidth || crop.y + crop.height > imageHeight) {
    throw new Error('A área de recorte ultrapassa os limites da imagem.')
  }
  validateDimensions(crop.width, crop.height)
}

/** Crops source-image pixels and returns a PNG compatible with ResumoSelect documents. */
export async function cropImageDataUrl(dataUrl: string, crop: CropRect): Promise<CroppedImage> {
  parseImageDataUrl(dataUrl)
  const image = await loadImage(dataUrl)
  validateDimensions(image.naturalWidth, image.naturalHeight)
  validateCropRect(crop, image.naturalWidth, image.naturalHeight)

  const canvas = document.createElement('canvas')
  canvas.width = crop.width
  canvas.height = crop.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('O navegador não disponibilizou o processamento de imagem.')

  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    crop.width,
    crop.height,
  )

  const croppedDataUrl = canvas.toDataURL('image/png')
  if (!croppedDataUrl.startsWith('data:image/png;base64,') || croppedDataUrl.length <= 'data:image/png;base64,'.length) {
    throw new Error('Não foi possível codificar a imagem recortada.')
  }

  return { dataUrl: croppedDataUrl, width: crop.width, height: crop.height }
}
