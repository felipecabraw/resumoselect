import type { CaptureBlock, TopicContentItem } from '../types'

export const CLOUD_ASSET_PREFIX = 'cloud-asset://'

export type SupportedAssetMimeType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'

export type ExtractedCloudAsset = {
  hash: string
  mimeType: SupportedAssetMimeType
  extension: string
  bytes: Uint8Array
}

export type ExtractedDocumentAssets = {
  blocks: CaptureBlock[]
  assets: ExtractedCloudAsset[]
}

const MIME_TO_EXTENSION: Record<SupportedAssetMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i

function decodeBase64(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '')
  if (typeof atob === 'function') {
    const binary = atob(cleaned)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  }
  return Uint8Array.from(Buffer.from(cleaned, 'base64'))
}

export function encodeBytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let base64: string
  if (typeof btoa === 'function') {
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
    }
    base64 = btoa(binary)
  } else {
    base64 = Buffer.from(bytes).toString('base64')
  }
  return `data:${mimeType};base64,${base64}`
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const digest = await crypto.subtle.digest('SHA-256', copy)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export function parseCloudAssetHash(src: string): string | null {
  if (!src.startsWith(CLOUD_ASSET_PREFIX)) return null
  const hash = src.slice(CLOUD_ASSET_PREFIX.length).trim().toLowerCase()
  return /^[0-9a-f]{64}$/.test(hash) ? hash : null
}

export async function extractDocumentAssets(
  blocks: CaptureBlock[],
): Promise<ExtractedDocumentAssets> {
  const assetMap = new Map<string, ExtractedCloudAsset>()

  const convertSrc = async (src: string): Promise<string> => {
    const match = DATA_URL_PATTERN.exec(src)
    if (!match) return src
    const mimeType = match[1].toLowerCase() as SupportedAssetMimeType
    const bytes = decodeBase64(match[2])
    if (bytes.byteLength === 0) return src
    const hash = await sha256Hex(bytes)
    if (!assetMap.has(hash)) {
      assetMap.set(hash, {
        hash,
        mimeType,
        extension: MIME_TO_EXTENSION[mimeType],
        bytes,
      })
    }
    return `${CLOUD_ASSET_PREFIX}${hash}`
  }

  const nextBlocks: CaptureBlock[] = []
  for (const block of blocks) {
    if (block.kind === 'image') {
      nextBlocks.push({ ...block, src: await convertSrc(block.src) })
      continue
    }
    if (!block.items?.length) {
      nextBlocks.push({ ...block })
      continue
    }
    const nextItems: TopicContentItem[] = []
    for (const item of block.items) {
      if (item.kind === 'image') {
        nextItems.push({ ...item, src: await convertSrc(item.src) })
      } else {
        nextItems.push({ ...item })
      }
    }
    nextBlocks.push({ ...block, items: nextItems })
  }

  return {
    blocks: nextBlocks,
    assets: Array.from(assetMap.values()),
  }
}

export async function hydrateDocumentAssets(
  blocks: CaptureBlock[],
  resolveAssetDataUrl: (hash: string) => Promise<string | null>,
): Promise<CaptureBlock[]> {
  const cache = new Map<string, string | null>()

  const resolveSrc = async (src: string): Promise<string> => {
    const hash = parseCloudAssetHash(src)
    if (!hash) return src
    if (!cache.has(hash)) {
      cache.set(hash, await resolveAssetDataUrl(hash))
    }
    return cache.get(hash) ?? src
  }

  const nextBlocks: CaptureBlock[] = []
  for (const block of blocks) {
    if (block.kind === 'image') {
      nextBlocks.push({ ...block, src: await resolveSrc(block.src) })
      continue
    }
    if (!block.items?.length) {
      nextBlocks.push({ ...block })
      continue
    }
    const nextItems: TopicContentItem[] = []
    for (const item of block.items) {
      if (item.kind === 'image') {
        nextItems.push({ ...item, src: await resolveSrc(item.src) })
      } else {
        nextItems.push({ ...item })
      }
    }
    nextBlocks.push({ ...block, items: nextItems })
  }

  return nextBlocks
}
