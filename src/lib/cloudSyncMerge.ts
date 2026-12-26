import type { LibraryState, SummaryDocument } from '../types'
import { normalizeDocuments } from './documentModel'

export type MergeRemoteLibraryInput = {
  liveDocuments: SummaryDocument[]
  savedSignatures: ReadonlyMap<string, string>
  remoteLibrary: LibraryState
}

export type MergeRemoteLibraryResult = {
  documents: SummaryDocument[]
  savedSignatures: Map<string, string>
  preservedDirtyIds: string[]
  hasUnsavedDocuments: boolean
}

/**
 * Guarantees that every local edit produces a strictly greater ISO timestamp
 * than the previous `updatedAt`, preventing same-millisecond captures from
 * colliding with `savedSignaturesRef`.
 */
export function nextMonotonicUpdatedAt(
  previousUpdatedAt?: string | null,
  nowMs: number = Date.now(),
): string {
  const previousMs = previousUpdatedAt ? Date.parse(previousUpdatedAt) : Number.NaN
  const targetMs = Number.isFinite(previousMs) && nowMs <= previousMs ? previousMs + 1 : nowMs
  return new Date(targetMs).toISOString()
}

/**
 * Merges a remote/SQLite library snapshot returned by cloud sync into the live
 * React state WITHOUT overwriting any document that has unsaved in-memory edits.
 * Preserved dirty documents keep their previous saved signature so the debounced
 * SQLite persistence and follow-up cloud sync still run for them.
 */
export function mergeRemoteLibraryIntoLiveState({
  liveDocuments,
  savedSignatures,
  remoteLibrary,
}: MergeRemoteLibraryInput): MergeRemoteLibraryResult {
  const dirtyById = new Map<string, SummaryDocument>()
  for (const liveDoc of liveDocuments) {
    if (savedSignatures.get(liveDoc.id) !== liveDoc.updatedAt) {
      dirtyById.set(liveDoc.id, liveDoc)
    }
  }

  const nextSavedSignatures = new Map<string, string>()
  const preservedDirtyIds: string[] = []
  const merged: SummaryDocument[] = []
  const seenIds = new Set<string>()

  for (const remoteDoc of remoteLibrary.documents) {
    seenIds.add(remoteDoc.id)
    const dirtyLiveDoc = dirtyById.get(remoteDoc.id)
    if (dirtyLiveDoc) {
      merged.push(dirtyLiveDoc)
      preservedDirtyIds.push(dirtyLiveDoc.id)
      const previousSaved = savedSignatures.get(dirtyLiveDoc.id)
      if (previousSaved !== undefined) {
        nextSavedSignatures.set(dirtyLiveDoc.id, previousSaved)
      }
    } else {
      merged.push(remoteDoc)
      nextSavedSignatures.set(remoteDoc.id, remoteDoc.updatedAt)
    }
  }

  const brandNewDirtyDocs: SummaryDocument[] = []
  for (const [id, dirtyLiveDoc] of dirtyById.entries()) {
    if (seenIds.has(id)) continue
    brandNewDirtyDocs.push(dirtyLiveDoc)
    preservedDirtyIds.push(id)
    const previousSaved = savedSignatures.get(id)
    if (previousSaved !== undefined) {
      nextSavedSignatures.set(id, previousSaved)
    }
  }

  return {
    documents: normalizeDocuments([...brandNewDirtyDocs, ...merged]),
    savedSignatures: nextSavedSignatures,
    preservedDirtyIds,
    hasUnsavedDocuments: preservedDirtyIds.length > 0,
  }
}
