import { describe, expect, it } from 'vitest'

import type { LibraryState, SummaryDocument } from '../types'
import { mergeRemoteLibraryIntoLiveState, nextMonotonicUpdatedAt } from './cloudSyncMerge'

function makeDoc(id: string, title: string, updatedAt: string, contents: string[]): SummaryDocument {
  return {
    id,
    title,
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt,
    folderId: null,
    blocks: contents.map((content, index) => ({
      id: `${id}-b${index + 1}`,
      kind: 'text',
      content,
      createdAt: updatedAt,
    })),
  }
}

describe('cloudSyncMerge', () => {
  it('preserves unsaved in-memory captures when remote sync returns an older snapshot', () => {
    const liveDoc = makeDoc('doc-1', 'Direito Penal', '2026-12-09T10:05:02.000Z', [
      'Captura 1',
      'Captura 2 ainda não gravada no SQLite',
    ])
    const remoteDoc = makeDoc('doc-1', 'Direito Penal', '2026-12-09T10:05:00.000Z', ['Captura 1'])
    const otherRemoteDoc = makeDoc('doc-2', 'De outro PC', '2026-12-09T10:04:00.000Z', ['Bloco remoto'])

    const savedSignatures = new Map<string, string>([['doc-1', '2026-12-09T10:05:00.000Z']])
    const remoteLibrary: LibraryState = {
      documents: [remoteDoc, otherRemoteDoc],
      folders: [],
      unreadableIds: [],
    }

    const result = mergeRemoteLibraryIntoLiveState({
      liveDocuments: [liveDoc],
      savedSignatures,
      remoteLibrary,
    })

    const mergedDoc1 = result.documents.find((d) => d.id === 'doc-1')
    const mergedDoc2 = result.documents.find((d) => d.id === 'doc-2')

    expect(mergedDoc1?.blocks).toHaveLength(2)
    expect(mergedDoc1?.blocks[1]).toMatchObject({ content: 'Captura 2 ainda não gravada no SQLite' })
    expect(mergedDoc2?.title).toBe('De outro PC')
    // Dirty signature must remain stale so debounced save still persists Capture 2!
    expect(result.savedSignatures.get('doc-1')).toBe('2026-12-09T10:05:00.000Z')
    expect(result.savedSignatures.get('doc-1')).not.toBe(mergedDoc1?.updatedAt)
    expect(result.savedSignatures.get('doc-2')).toBe('2026-12-09T10:04:00.000Z')
    expect(result.preservedDirtyIds).toEqual(['doc-1'])
    expect(result.hasUnsavedDocuments).toBe(true)
  })

  it('preserves a newly created unsaved document that is not yet present in remoteLibrary', () => {
    const brandNewDoc = makeDoc('doc-new', 'Novo resumo', '2026-12-09T10:06:00.000Z', ['Primeiro trecho'])
    const remoteDoc = makeDoc('doc-old', 'Resumo antigo', '2026-12-09T09:00:00.000Z', ['Antigo'])

    const result = mergeRemoteLibraryIntoLiveState({
      liveDocuments: [brandNewDoc],
      savedSignatures: new Map(),
      remoteLibrary: { documents: [remoteDoc], folders: [], unreadableIds: [] },
    })

    expect(result.documents.map((d) => d.id)).toEqual(['doc-new', 'doc-old'])
    expect(result.savedSignatures.has('doc-new')).toBe(false)
    expect(result.preservedDirtyIds).toEqual(['doc-new'])
    expect(result.hasUnsavedDocuments).toBe(true)
  })

  it('adopts remote updates cleanly for documents without unsaved local edits', () => {
    const liveClean = makeDoc('doc-1', 'Direito Civil', '2026-12-09T10:00:00.000Z', ['Antigo'])
    const remoteUpdated = makeDoc('doc-1', 'Direito Civil', '2026-12-09T10:10:00.000Z', ['Antigo', 'Do PC 2'])

    const result = mergeRemoteLibraryIntoLiveState({
      liveDocuments: [liveClean],
      savedSignatures: new Map([['doc-1', '2026-12-09T10:00:00.000Z']]),
      remoteLibrary: { documents: [remoteUpdated], folders: [], unreadableIds: [] },
    })

    expect(result.documents[0]?.blocks).toHaveLength(2)
    expect(result.savedSignatures.get('doc-1')).toBe('2026-12-09T10:10:00.000Z')
    expect(result.preservedDirtyIds).toEqual([])
    expect(result.hasUnsavedDocuments).toBe(false)
  })

  it('advances updatedAt monotonically even when two edits happen within the same millisecond', () => {
    const prev = '2026-12-09T10:00:00.500Z'
    const sameMs = Date.parse(prev)
    const next = nextMonotonicUpdatedAt(prev, sameMs)

    expect(next).toBe('2026-12-09T10:00:00.501Z')
    expect(next > prev).toBe(true)
  })
})
