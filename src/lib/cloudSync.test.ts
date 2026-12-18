import { describe, expect, it, vi } from 'vitest'

import type { LibraryState, SummaryDocument } from '../types'
import {
  createCloudSyncController,
  type CloudSyncLocalAdapter,
  type CloudSyncRemoteAdapter,
  type LocalSyncState,
  type RemoteSyncBatch,
  type RemoteUpsertDocumentResult,
} from './cloudSync'
import { CLOUD_ASSET_PREFIX } from './cloudSyncAssets'

const PNG_PIXEL_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function makeDoc(id: string, title: string, text = 'Conteúdo', withImage = false): SummaryDocument {
  return {
    id,
    title,
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T10:05:00.000Z',
    folderId: null,
    blocks: [
      {
        id: `${id}-b1`,
        kind: 'text',
        content: text,
        createdAt: '2026-12-09T10:00:00.000Z',
      },
      ...(withImage
        ? [
            {
              id: `${id}-img`,
              kind: 'image' as const,
              src: PNG_PIXEL_DATA_URL,
              width: 10,
              height: 10,
              createdAt: '2026-12-09T10:01:00.000Z',
            },
          ]
        : []),
    ],
  }
}

function createMemoryLocalAdapter(initial: Partial<LocalSyncState> = {}) {
  let state: LocalSyncState = {
    accountId: '550e8400-e29b-41d4-a716-446655440000',
    outbox: [],
    documentRevisions: {},
    folderRevisions: {},
    lastPullAt: null,
    legacyDocuments: [],
    ...initial,
  }
  const appliedBatches: RemoteSyncBatch[] = []
  const pushed: Array<{ entityType: string; entityId: string; revision: number }> = []
  const errors: Array<{ entityType: string; entityId: string; error: string }> = []

  const adapter: CloudSyncLocalAdapter = {
    async getLocalState() {
      return structuredClone(state)
    },
    async markPushed(entityType, entityId, revision, syncedAt) {
      pushed.push({ entityType, entityId, revision })
      state = {
        ...state,
        outbox: state.outbox.filter(
          (item) => !(item.entityType === entityType && item.entityId === entityId),
        ),
        documentRevisions:
          entityType === 'document'
            ? { ...state.documentRevisions, [entityId]: revision }
            : state.documentRevisions,
        folderRevisions:
          entityType === 'folder'
            ? { ...state.folderRevisions, [entityId]: revision }
            : state.folderRevisions,
        lastPullAt: state.lastPullAt ?? syncedAt,
      }
    },
    async markError(entityType, entityId, errorMessage) {
      errors.push({ entityType, entityId, error: errorMessage })
    },
    async applyRemoteBatch(batch): Promise<LibraryState> {
      appliedBatches.push(structuredClone(batch))
      const nextDocs = batch.documents
        .filter((item) => !item.deletedAt)
        .map((item) => item.document)
      const nextDocRevs = { ...state.documentRevisions }
      for (const item of batch.documents) {
        nextDocRevs[item.document.id] = item.revision
      }
      const nextOutbox = state.outbox.filter(
        (entry) =>
          !batch.documents.some(
            (doc) => entry.entityType === 'document' && entry.entityId === doc.document.id,
          ),
      )
      for (const copy of batch.conflictCopies) {
        nextOutbox.push({
          entityType: 'document',
          entityId: copy.id,
          operation: 'upsert',
          queuedAt: batch.syncedAt,
          retryCount: 0,
          lastError: null,
          expectedRevision: 0,
          document: copy,
          deletedAt: null,
          folder: null,
        })
      }
      state = {
        ...state,
        outbox: nextOutbox,
        documentRevisions: nextDocRevs,
        lastPullAt: batch.syncedAt,
      }
      return {
        documents: [...nextDocs, ...batch.conflictCopies],
        folders: batch.folders
          .filter((folder) => !folder.deletedAt)
          .map((folder) => ({ id: folder.id, name: folder.name })),
        unreadableIds: [],
      }
    },
  }

  return { adapter, appliedBatches, pushed, errors, getState: () => state }
}

describe('cloudSync controller', () => {
  it('uploads extracted image assets before upserting document and marks it synced', async () => {
    const doc = makeDoc('doc-1', 'Anatomia', 'Texto base', true)
    const local = createMemoryLocalAdapter({
      outbox: [
        {
          entityType: 'document',
          entityId: 'doc-1',
          operation: 'upsert',
          queuedAt: '2026-12-09T10:05:00.000Z',
          retryCount: 0,
          lastError: null,
          expectedRevision: 0,
          document: doc,
          deletedAt: null,
          folder: null,
        },
      ],
    })

    const calls: string[] = []
    const uploadedHashes: string[] = []
    let receivedBlocks: unknown = null

    const remote: CloudSyncRemoteAdapter = {
      async uploadAsset(_userId, asset) {
        calls.push('uploadAsset')
        uploadedHashes.push(asset.hash)
      },
      async downloadAsset() {
        return null
      },
      async upsertFolder() {
        return { status: 'ok', revision: 1 }
      },
      async upsertDocument(input) {
        calls.push('upsertDocument')
        receivedBlocks = input.document.blocks
        return { status: 'ok', revision: 1, updatedAt: '2026-12-09T10:06:00.000Z' }
      },
      async pullChanges() {
        return { folders: [], documents: [] }
      },
    }

    const controller = createCloudSyncController({
      local: local.adapter,
      remote,
      isOnline: () => true,
      now: () => '2026-12-09T10:06:00.000Z',
    })

    const result = await controller.syncNow()

    expect(calls).toEqual(['uploadAsset', 'upsertDocument'])
    expect(uploadedHashes).toHaveLength(1)
    expect(JSON.stringify(receivedBlocks)).toContain(`${CLOUD_ASSET_PREFIX}${uploadedHashes[0]}`)
    expect(local.pushed).toEqual([{ entityType: 'document', entityId: 'doc-1', revision: 1 }])
    expect(result.snapshot.status).toBe('synced')
    expect(result.snapshot.pendingCount).toBe(0)
  })

  it('stays offline without mutating outbox and succeeds once connectivity returns', async () => {
    const doc = makeDoc('doc-offline', 'Editado sem internet')
    const local = createMemoryLocalAdapter({
      outbox: [
        {
          entityType: 'document',
          entityId: 'doc-offline',
          operation: 'upsert',
          queuedAt: '2026-12-09T10:05:00.000Z',
          retryCount: 0,
          lastError: null,
          expectedRevision: 0,
          document: doc,
          deletedAt: null,
          folder: null,
        },
      ],
    })

    let online = false
    const upsertSpy = vi.fn<CloudSyncRemoteAdapter['upsertDocument']>(async () => ({
      status: 'ok',
      revision: 1,
      updatedAt: '2026-12-09T10:10:00.000Z',
    }))

    const remote: CloudSyncRemoteAdapter = {
      uploadAsset: vi.fn(async () => undefined),
      downloadAsset: vi.fn(async () => null),
      upsertFolder: vi.fn(async () => ({ status: 'ok' as const, revision: 1 })),
      upsertDocument: upsertSpy,
      pullChanges: vi.fn(async () => ({ folders: [], documents: [] })),
    }

    const controller = createCloudSyncController({
      local: local.adapter,
      remote,
      isOnline: () => online,
      now: () => '2026-12-09T10:10:00.000Z',
    })

    const offlineResult = await controller.syncNow()
    expect(offlineResult.snapshot.status).toBe('offline')
    expect(offlineResult.snapshot.pendingCount).toBe(1)
    expect(upsertSpy).not.toHaveBeenCalled()

    online = true
    const onlineResult = await controller.syncNow()
    expect(onlineResult.snapshot.status).toBe('synced')
    expect(onlineResult.snapshot.pendingCount).toBe(0)
    expect(upsertSpy).toHaveBeenCalledTimes(1)
  })

  it('preserves both versions on revision conflict by creating a conflict copy and adopting server revision', async () => {
    const localDoc = makeDoc('doc-shared', 'Direito Penal', 'Alteração do notebook')
    const serverDoc = makeDoc('doc-shared', 'Direito Penal', 'Alteração do desktop')

    const local = createMemoryLocalAdapter({
      documentRevisions: { 'doc-shared': 2 },
      outbox: [
        {
          entityType: 'document',
          entityId: 'doc-shared',
          operation: 'upsert',
          queuedAt: '2026-12-09T10:05:00.000Z',
          retryCount: 0,
          lastError: null,
          expectedRevision: 2,
          document: localDoc,
          deletedAt: null,
          folder: null,
        },
      ],
    })

    const upsertCalls: Array<{ id: string; title: string; expectedRevision: number }> = []
    const remote: CloudSyncRemoteAdapter = {
      uploadAsset: vi.fn(async () => undefined),
      downloadAsset: vi.fn(async () => null),
      upsertFolder: vi.fn(async () => ({ status: 'ok' as const, revision: 1 })),
      async upsertDocument(input): Promise<RemoteUpsertDocumentResult> {
        upsertCalls.push({
          id: input.document.id,
          title: input.document.title,
          expectedRevision: input.expectedRevision,
        })
        if (input.document.id === 'doc-shared') {
          return {
            status: 'conflict',
            serverRevision: 3,
            serverDocument: serverDoc,
            serverDeletedAt: null,
          }
        }
        return { status: 'ok', revision: 1, updatedAt: '2026-12-09T10:12:00.000Z' }
      },
      pullChanges: vi.fn(async () => ({ folders: [], documents: [] })),
    }

    const controller = createCloudSyncController({
      local: local.adapter,
      remote,
      isOnline: () => true,
      now: () => '2026-12-09T10:12:00.000Z',
      createId: () => 'conflict-copy-id',
    })

    const result = await controller.syncNow()

    expect(result.snapshot.status).toBe('conflict')
    expect(result.snapshot.conflicts).toHaveLength(1)
    expect(result.snapshot.conflicts[0]).toMatchObject({
      originalDocumentId: 'doc-shared',
      conflictCopyId: 'conflict-copy-id',
    })
    // Local batch received both the server document (rev 3) and the conflict copy preserving local edits.
    expect(local.appliedBatches).toHaveLength(1)
    expect(local.appliedBatches[0]!.documents[0]!.document.blocks[0]).toMatchObject({
      content: 'Alteração do desktop',
    })
    expect(local.appliedBatches[0]!.conflictCopies[0]!.id).toBe('conflict-copy-id')
    expect(local.appliedBatches[0]!.conflictCopies[0]!.blocks[0]).toMatchObject({
      content: 'Alteração do notebook',
    })
    // Conflict copy was also pushed safely as its own new cloud document.
    expect(upsertCalls.map((c) => c.id)).toEqual(['doc-shared', 'conflict-copy-id'])
  })

  it('pulls documents from another computer and hydrates cloud-asset images back into data URLs', async () => {
    const local = createMemoryLocalAdapter({
      lastPullAt: '2026-12-09T09:00:00.000Z',
    })
    const fakeHash = 'a'.repeat(64)
    const remote: CloudSyncRemoteAdapter = {
      uploadAsset: vi.fn(async () => undefined),
      async downloadAsset(_userId, hash) {
        if (hash !== fakeHash) return null
        return { bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' }
      },
      upsertFolder: vi.fn(async () => ({ status: 'ok' as const, revision: 1 })),
      upsertDocument: vi.fn(async () => ({
        status: 'ok' as const,
        revision: 1,
        updatedAt: '2026-12-09T10:20:00.000Z',
      })),
      async pullChanges() {
        return {
          folders: [{ id: 'f-remote', name: 'Física', revision: 1, deletedAt: null }],
          documents: [
            {
              revision: 2,
              deletedAt: null,
              document: {
                id: 'doc-from-pc-2',
                title: 'Termodinâmica',
                folderId: 'f-remote',
                createdAt: '2026-12-09T10:15:00.000Z',
                updatedAt: '2026-12-09T10:19:00.000Z',
                blocks: [
                  {
                    id: 'img-remote',
                    kind: 'image',
                    src: `${CLOUD_ASSET_PREFIX}${fakeHash}`,
                    width: 200,
                    height: 150,
                    createdAt: '2026-12-09T10:15:00.000Z',
                  },
                ],
              },
            },
          ],
        }
      },
    }

    const controller = createCloudSyncController({
      local: local.adapter,
      remote,
      isOnline: () => true,
      now: () => '2026-12-09T10:20:00.000Z',
    })

    const result = await controller.syncNow()

    expect(result.snapshot.status).toBe('synced')
    expect(result.library?.folders).toEqual([{ id: 'f-remote', name: 'Física' }])
    expect(result.library?.documents).toHaveLength(1)
    const pulledBlock = result.library?.documents[0]?.blocks[0]
    expect(pulledBlock?.kind === 'image' && pulledBlock.src).toBe('data:image/png;base64,AQID')
  })
})
