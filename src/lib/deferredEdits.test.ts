import { describe, expect, it } from 'vitest'
import { replayDeferredEdits } from './deferredEdits'
import { appendCapture } from './documentModel'
import type { SummaryDocument } from '../types'
const original: SummaryDocument = { id: 'a', title: 'Aula', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', blocks: [] }
const capture = (document: SummaryDocument): SummaryDocument => ({ ...document, blocks: [...document.blocks, { id: `block-${document.blocks.length}`, kind: 'text', content: 'Captura', createdAt: original.createdAt }] })
describe('captures during library transactions', () => {
  it('preserves the committed folder and replays every capture', () => {
    const [result] = replayDeferredEdits([{ ...original, folderId: 'f' }], [{ original, update: capture }, { original, update: capture }], new Set(['f']))
    expect(result.folderId).toBe('f')
    expect(result.blocks).toHaveLength(2)
    expect(result.updatedAt).not.toBe(original.updatedAt)
  })
  it('preserves captures to deleted targets as one recovery copy without resurrecting the deleted id', () => {
    const [result] = replayDeferredEdits([], [{ original, update: capture }, { original, update: capture }], new Set())
    expect(result.id).not.toBe(original.id)
    expect(result.title).toContain('recuperada')
    expect(result.blocks).toHaveLength(2)
  })
  it('applies captures on top of restored contents', () => {
    const [result] = replayDeferredEdits([{ ...capture(original), title: 'Restaurado' }], [{ original, update: capture }], new Set())
    expect(result.title).toBe('Restaurado')
    expect(result.blocks).toHaveLength(2)
  })
  it('preserves real text and image captures when a restored backup removes their former topic', () => {
    const previous: SummaryDocument = { ...original, blocks: [{ id: 'old-topic', kind: 'text', isTopic: true, content: 'Tópico antigo', items: [], createdAt: original.createdAt }] }
    const text = { id: 'text', kind: 'text' as const, content: 'Capturado', createdAt: original.createdAt }
    const image = { id: 'image', kind: 'image' as const, src: 'data:image/png;base64,iVBORw0KGgo=', width: 1, height: 1, createdAt: original.createdAt }
    const [result] = replayDeferredEdits([original], [
      { original: previous, update: (document) => appendCapture(document, text) },
      { original: previous, update: (document) => appendCapture(document, image) },
    ], new Set())
    expect(result.blocks).toEqual([text, image])
  })
})
