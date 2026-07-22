import { describe, expect, it } from 'vitest'
import { appendCapture, normalizeDocument, undoLatestCapture } from './documentModel'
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
})
