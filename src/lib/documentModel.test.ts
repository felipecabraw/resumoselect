// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { appendCapture, mergeSelectedTextBlocks, normalizeDocument, undoLatestCapture } from './documentModel'
import type { SummaryDocument } from '../types'

const base: SummaryDocument = { id: 'doc', title: 'Teste', createdAt: '2026-01-01', updatedAt: '2026-01-01', blocks: [] }

describe('documentModel', () => {
  it('keeps text and images in capture order inside the active topic', () => {
    let document = appendCapture(base, { id: 'topic', kind: 'text', content: 'Tema', isTopic: true, items: [], createdAt: '2026-01-01T00:00:00Z' })
    document = appendCapture(document, { id: 'text', kind: 'text', content: 'Trecho', createdAt: '2026-01-01T00:00:01Z' })
    document = appendCapture(document, { id: 'image', kind: 'image', src: 'data:image/png;base64,x', width: 20, height: 10, createdAt: '2026-01-01T00:00:02Z' })
    const topic = document.blocks[0]
    expect(topic.kind === 'text' ? topic.items?.map((item) => item.id) : []).toEqual(['text', 'image'])
  })

  it('migrates legacy root images to the preceding topic by timestamp', () => {
    const migrated = normalizeDocument({ ...base, blocks: [
      { id: 'topic', kind: 'text', content: 'Tema', isTopic: true, items: [{ id: 'text', content: 'Trecho', createdAt: '2026-01-01T00:00:03Z' } as never], createdAt: '2026-01-01T00:00:00Z' },
      { id: 'image', kind: 'image', src: 'data:image/png;base64,x', width: 20, height: 10, createdAt: '2026-01-01T00:00:02Z' },
    ] })
    const topic = migrated.blocks[0]
    expect(migrated.blocks).toHaveLength(1)
    expect(topic.kind === 'text' ? topic.items?.map((item) => item.id) : []).toEqual(['image', 'text'])
  })

  it('undoes the most recent nested capture before the topic itself', () => {
    const document = normalizeDocument({ ...base, blocks: [{ id: 'topic', kind: 'text', content: 'Tema', isTopic: true, items: [
      { id: 'text', kind: 'text', content: 'Trecho', createdAt: '2026-01-01T00:00:02Z' },
    ], createdAt: '2026-01-01T00:00:00Z' }] })
    const undone = undoLatestCapture(document)
    const topic = undone.blocks[0]
    expect(topic.kind === 'text' ? topic.items : []).toEqual([])
  })

  it('merges selected consecutive text blocks in their document order', () => {
    const document: SummaryDocument = {
      ...base,
      blocks: [
        { id: 'a', kind: 'text', content: 'Primeiro', createdAt: '2026-01-01T00:00:01Z' },
        { id: 'b', kind: 'text', content: 'Segundo', createdAt: '2026-01-01T00:00:02Z' },
        { id: 'c', kind: 'text', content: 'Terceiro', createdAt: '2026-01-01T00:00:03Z' },
      ],
    }

    const merged = mergeSelectedTextBlocks(document, ['c', 'b'])
    expect(merged?.blocks.map((block) => block.id)).toEqual(['a', 'b'])
    expect(merged?.blocks[1]).toMatchObject({ content: 'Segundo\n\nTerceiro' })
  })

  it('refuses non-consecutive selections and topic headings', () => {
    const document: SummaryDocument = {
      ...base,
      blocks: [
        { id: 'a', kind: 'text', content: 'Primeiro', createdAt: '2026-01-01T00:00:01Z' },
        { id: 'topic', kind: 'text', content: 'Tema', isTopic: true, items: [], createdAt: '2026-01-01T00:00:02Z' },
        { id: 'c', kind: 'text', content: 'Terceiro', createdAt: '2026-01-01T00:00:03Z' },
      ],
    }

    expect(mergeSelectedTextBlocks(document, ['a', 'c'])).toBeNull()
    expect(mergeSelectedTextBlocks(document, ['a', 'topic'])).toBeNull()
  })

  it('keeps each inline appearance when merging formatted text', () => {
    const document: SummaryDocument = {
      ...base,
      blocks: [
        { id: 'a', kind: 'text', content: 'Primeiro', html: '<p style="font-weight: 700">Primeiro</p>', createdAt: '2026-01-01T00:00:01Z' },
        { id: 'b', kind: 'text', content: 'Segundo', html: '<p>Texto <em>em itálico</em></p>', createdAt: '2026-01-01T00:00:02Z' },
      ],
    }

    const merged = mergeSelectedTextBlocks(document, ['a', 'b'])

    expect(merged?.blocks[0]).toMatchObject({
      content: 'Primeiro\n\nSegundo',
      html: '<p style="font-weight: 700;">Primeiro</p><p><br></p><p>Texto <em>em itálico</em></p>',
    })
  })
})
