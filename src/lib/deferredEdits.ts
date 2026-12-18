import { v7 as uuid } from 'uuid'
import type { SummaryDocument } from '../types'

export type DeferredEdit = { original: SummaryDocument; update: (document: SummaryDocument) => SummaryDocument }

/** Replay captures after a library transaction; deleted targets become recovery copies. */
export function replayDeferredEdits(documents: SummaryDocument[], edits: DeferredEdit[], folderIds: Set<string>) {
  const result = [...documents]
  const recovered = new Map<string, string>()
  for (const { original, update } of edits) {
    const target = recovered.get(original.id) ?? original.id
    let index = result.findIndex((document) => document.id === target)
    if (index < 0) {
      const id = uuid()
      recovered.set(original.id, id)
      result.push({ ...original, id, title: `${original.title.slice(0, 210)} (captura recuperada)`, folderId: folderIds.has(original.folderId ?? '') ? original.folderId : undefined })
      index = result.length - 1
    }
    const current = result[index]
    result[index] = { ...update(current), id: current.id, updatedAt: new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString() }
  }
  return result
}
