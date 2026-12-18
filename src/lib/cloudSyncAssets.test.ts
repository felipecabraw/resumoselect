import { describe, expect, it } from 'vitest'

import type { CaptureBlock } from '../types'
import {
  CLOUD_ASSET_PREFIX,
  extractDocumentAssets,
  hydrateDocumentAssets,
} from './cloudSyncAssets'

const PNG_PIXEL_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

describe('cloudSyncAssets', () => {
  it('extracts top-level and nested topic data-URL images into deduplicated cloud-asset references', async () => {
    const blocks: CaptureBlock[] = [
      {
        id: 'img-1',
        kind: 'image',
        src: PNG_PIXEL_DATA_URL,
        width: 100,
        height: 80,
        caption: 'Diagrama 1',
        createdAt: '2026-12-09T10:00:00.000Z',
      },
      {
        id: 'topic-1',
        kind: 'text',
        content: 'Tópico 1',
        isTopic: true,
        createdAt: '2026-12-09T10:01:00.000Z',
        items: [
          {
            id: 'item-text',
            kind: 'text',
            content: 'Resumo importante',
            createdAt: '2026-12-09T10:01:10.000Z',
          },
          {
            id: 'item-img',
            kind: 'image',
            src: PNG_PIXEL_DATA_URL,
            width: 100,
            height: 80,
            createdAt: '2026-12-09T10:01:20.000Z',
          },
        ],
      },
    ]

    const extracted = await extractDocumentAssets(blocks)

    expect(extracted.assets).toHaveLength(1)
    const asset = extracted.assets[0]!
    expect(asset.hash).toMatch(/^[0-9a-f]{64}$/)
    expect(asset.mimeType).toBe('image/png')
    expect(asset.bytes.byteLength).toBeGreaterThan(0)

    const expectedRef = `${CLOUD_ASSET_PREFIX}${asset.hash}`
    expect(extracted.blocks[0]?.kind === 'image' && extracted.blocks[0].src).toBe(expectedRef)
    const topic = extracted.blocks[1]
    expect(topic?.kind === 'text' && topic.items?.[1]?.kind === 'image' && topic.items[1].src).toBe(
      expectedRef,
    )
    // Original input blocks must not be mutated.
    expect(blocks[0]?.kind === 'image' && blocks[0].src).toBe(PNG_PIXEL_DATA_URL)
  })

  it('hydrates cloud-asset references back into data URLs for both top-level and nested images', async () => {
    const extracted = await extractDocumentAssets([
      {
        id: 'img-1',
        kind: 'image',
        src: PNG_PIXEL_DATA_URL,
        width: 10,
        height: 10,
        createdAt: '2026-12-09T10:00:00.000Z',
      },
    ])
    const hash = extracted.assets[0]!.hash
    const lookup = new Map<string, string>([[hash, PNG_PIXEL_DATA_URL]])

    const hydrated = await hydrateDocumentAssets(extracted.blocks, async (requestedHash) => {
      return lookup.get(requestedHash) ?? null
    })

    expect(hydrated[0]?.kind === 'image' && hydrated[0].src).toBe(PNG_PIXEL_DATA_URL)
  })
})
