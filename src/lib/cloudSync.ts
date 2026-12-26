import { invoke } from '@tauri-apps/api/core'
import { v7 as uuid } from 'uuid'

import type { LibraryFolder, LibraryState, SummaryDocument } from '../types'
import {
  encodeBytesToDataUrl,
  extractDocumentAssets,
  hydrateDocumentAssets,
  type ExtractedCloudAsset,
} from './cloudSyncAssets'
import { isTauri } from './desktop'
import { getSupabaseClient } from './supabase'

export type SyncOutboxItem = {
  entityType: 'document' | 'folder'
  entityId: string
  operation: 'upsert' | 'trash' | 'restore' | 'delete'
  queuedAt: string
  changeSeq?: number
  retryCount: number
  lastError: string | null
  expectedRevision: number
  document: SummaryDocument | null
  deletedAt: string | null
  folder: LibraryFolder | null
}

export type LegacyDocumentSummary = {
  id: string
  title: string
  updatedAt: string
  blockCount: number
  folderName: string | null
}

export type LocalSyncState = {
  accountId: string | null
  outbox: SyncOutboxItem[]
  documentRevisions: Record<string, number>
  folderRevisions: Record<string, number>
  lastPullAt: string | null
  legacyDocuments: LegacyDocumentSummary[]
}

export type RemoteSyncFolder = {
  id: string
  name: string
  revision: number
  deletedAt: string | null
}

export type RemoteSyncDocument = {
  document: SummaryDocument
  revision: number
  deletedAt: string | null
  expectedOutboxQueuedAt?: string
  expectedOutboxChangeSeq?: number
}

export type RemoteSyncBatch = {
  folders: RemoteSyncFolder[]
  documents: RemoteSyncDocument[]
  conflictCopies: SummaryDocument[]
  syncedAt: string
}

export type RemoteUpsertDocumentResult =
  | { status: 'ok'; revision: number; updatedAt: string }
  | {
      status: 'conflict'
      serverRevision: number
      serverDocument: SummaryDocument | null
      serverDeletedAt: string | null
    }

export type CloudSyncLocalAdapter = {
  getLocalState: () => Promise<LocalSyncState>
  markPushed: (
    entityType: 'document' | 'folder',
    entityId: string,
    revision: number,
    syncedAt: string,
    expectedQueuedAt?: string,
    expectedChangeSeq?: number,
  ) => Promise<void>
  markError: (
    entityType: 'document' | 'folder',
    entityId: string,
    errorMessage: string,
  ) => Promise<void>
  applyRemoteBatch: (batch: RemoteSyncBatch) => Promise<LibraryState>
}

export type CloudSyncRemoteAdapter = {
  uploadAsset: (userId: string, asset: ExtractedCloudAsset) => Promise<void>
  downloadAsset: (userId: string, hash: string) => Promise<{ bytes: Uint8Array; mimeType: string } | null>
  upsertFolder: (input: {
    id: string
    name: string
    updatedAt: string
    deletedAt: string | null
    expectedRevision: number
  }) => Promise<{ status: 'ok'; revision: number }>
  upsertDocument: (input: {
    document: SummaryDocument
    deletedAt: string | null
    expectedRevision: number
  }) => Promise<RemoteUpsertDocumentResult>
  pullChanges: (since: string | null) => Promise<{
    folders: RemoteSyncFolder[]
    documents: RemoteSyncDocument[]
  }>
}

export type CloudSyncStatus =
  | 'local_only'
  | 'synced'
  | 'syncing'
  | 'pending'
  | 'offline'
  | 'conflict'
  | 'error'

export type CloudSyncConflict = {
  id: string
  originalDocumentId: string
  originalTitle: string
  conflictCopyId: string
  conflictCopyTitle: string
  detectedAt: string
}

export type CloudSyncProgress = {
  phase: 'push' | 'pull'
  completed: number
  total: number
}

export type CloudSyncSnapshot = {
  status: CloudSyncStatus
  accountId: string | null
  pendingCount: number
  lastSyncedAt: string | null
  lastError: string | null
  conflicts: CloudSyncConflict[]
  legacyDocuments: LegacyDocumentSummary[]
  progress?: CloudSyncProgress | null
}

export type CloudSyncController = {
  getSnapshot: () => CloudSyncSnapshot
  subscribe: (listener: (snapshot: CloudSyncSnapshot) => void) => () => void
  refreshLocalState: () => Promise<CloudSyncSnapshot>
  syncNow: () => Promise<{ snapshot: CloudSyncSnapshot; library?: LibraryState }>
  dismissConflict: (conflictId: string) => void
}

export const INITIAL_CLOUD_SYNC_SNAPSHOT: CloudSyncSnapshot = {
  status: 'local_only',
  accountId: null,
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
  conflicts: [],
  legacyDocuments: [],
  progress: null,
}

export function cloudSyncLabel(snapshot: CloudSyncSnapshot): string {
  switch (snapshot.status) {
    case 'local_only':
      return 'Somente local'
    case 'syncing':
      if (snapshot.progress?.phase === 'push' && snapshot.progress.total > 0) {
        return `Enviando ${Math.min(snapshot.progress.completed + 1, snapshot.progress.total)} de ${snapshot.progress.total}…`
      }
      if (snapshot.progress?.phase === 'pull') {
        return 'Atualizando da nuvem…'
      }
      return 'Sincronizando…'
    case 'synced':
      return 'Sincronizado'
    case 'pending':
      return snapshot.pendingCount > 0
        ? `Alterações pendentes (${snapshot.pendingCount})`
        : 'Alterações pendentes'
    case 'offline':
      return snapshot.pendingCount > 0
        ? `Offline (${snapshot.pendingCount} pendente${snapshot.pendingCount === 1 ? '' : 's'})`
        : 'Offline'
    case 'conflict':
      return `Conflito (${snapshot.conflicts.length})`
    case 'error':
      return 'Erro na sincronização'
  }
}

function formatConflictTitle(originalTitle: string, isoTimestamp: string): string {
  const date = new Date(isoTimestamp)
  const label = Number.isNaN(date.getTime())
    ? 'conflito'
    : date.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
  const suffix = ` (Cópia de conflito ${label})`
  const maxBase = Math.max(1, 240 - suffix.length)
  return `${originalTitle.trim().slice(0, maxBase)}${suffix}`
}

function errorToMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message
  if (typeof error === 'string' && error.trim()) return error
  return 'Não foi possível concluir a sincronização na nuvem.'
}

export function createCloudSyncController(options: {
  local: CloudSyncLocalAdapter
  remote: CloudSyncRemoteAdapter
  isOnline?: () => boolean
  now?: () => string
  createId?: () => string
}): CloudSyncController {
  const isOnline = options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const now = options.now ?? (() => new Date().toISOString())
  const createId = options.createId ?? (() => uuid())

  let snapshot: CloudSyncSnapshot = { ...INITIAL_CLOUD_SYNC_SNAPSHOT }
  let inFlight: Promise<{ snapshot: CloudSyncSnapshot; library?: LibraryState }> | null = null
  const listeners = new Set<(next: CloudSyncSnapshot) => void>()

  const emit = (next: CloudSyncSnapshot) => {
    snapshot = next
    for (const listener of listeners) {
      listener(snapshot)
    }
  }

  const deriveIdleStatus = (state: LocalSyncState, conflicts: CloudSyncConflict[]): CloudSyncStatus => {
    if (!state.accountId) return 'local_only'
    if (conflicts.length > 0) return 'conflict'
    if (!isOnline()) return state.outbox.length > 0 ? 'offline' : 'offline'
    if (state.outbox.length > 0) return 'pending'
    return 'synced'
  }

  const refreshLocalState = async (): Promise<CloudSyncSnapshot> => {
    const state = await options.local.getLocalState()
    const nextStatus = deriveIdleStatus(state, snapshot.conflicts)
    emit({
      ...snapshot,
      status: nextStatus,
      accountId: state.accountId,
      pendingCount: state.outbox.length,
      lastSyncedAt: state.lastPullAt ?? snapshot.lastSyncedAt,
      legacyDocuments: state.legacyDocuments,
    })
    return snapshot
  }

  const runSync = async (): Promise<{ snapshot: CloudSyncSnapshot; library?: LibraryState }> => {
    const initialState = await options.local.getLocalState()
    if (!initialState.accountId) {
      emit({
        ...INITIAL_CLOUD_SYNC_SNAPSHOT,
        legacyDocuments: initialState.legacyDocuments,
      })
      return { snapshot }
    }

    if (!isOnline()) {
      emit({
        ...snapshot,
        status: 'offline',
        accountId: initialState.accountId,
        pendingCount: initialState.outbox.length,
        lastSyncedAt: initialState.lastPullAt ?? snapshot.lastSyncedAt,
        legacyDocuments: initialState.legacyDocuments,
      })
      return { snapshot }
    }

    emit({
      ...snapshot,
      status: 'syncing',
      accountId: initialState.accountId,
      pendingCount: initialState.outbox.length,
      lastError: null,
      legacyDocuments: initialState.legacyDocuments,
      progress:
        initialState.outbox.length > 0
          ? { phase: 'push', completed: 0, total: initialState.outbox.length }
          : { phase: 'pull', completed: 0, total: 0 },
    })

    const userId = initialState.accountId
    const syncTimestamp = now()
    let latestLibrary: LibraryState | undefined
    const detectedConflicts: CloudSyncConflict[] = [...snapshot.conflicts]
    const knownDocRevisions: Record<string, number> = { ...initialState.documentRevisions }
    const knownFolderRevisions: Record<string, number> = { ...initialState.folderRevisions }
    const pendingConflictResolutions: Array<{
      item: SyncOutboxItem
      localDocument: SummaryDocument
      serverRevision: number
      serverDocument: SummaryDocument | null
      serverDeletedAt: string | null
    }> = []
    let hadError: string | null = null

    const pushDocumentWithAssets = async (
      document: SummaryDocument,
      deletedAt: string | null,
      expectedRevision: number,
    ): Promise<RemoteUpsertDocumentResult> => {
      const extracted = await extractDocumentAssets(document.blocks)
      for (const asset of extracted.assets) {
        await options.remote.uploadAsset(userId, asset)
      }
      return options.remote.upsertDocument({
        document: { ...document, blocks: extracted.blocks },
        deletedAt,
        expectedRevision,
      })
    }

    // 1. Push local outbox (folders first, then documents)
    for (const [index, item] of initialState.outbox.entries()) {
      emit({
        ...snapshot,
        status: 'syncing',
        progress: { phase: 'push', completed: index, total: initialState.outbox.length },
      })
      try {
        if (item.entityType === 'folder') {
          const isDelete = item.operation === 'delete' || !item.folder
          const result = await options.remote.upsertFolder({
            id: item.entityId,
            name: item.folder?.name ?? 'Pasta removida',
            updatedAt: item.queuedAt || syncTimestamp,
            deletedAt: isDelete ? syncTimestamp : null,
            expectedRevision: item.expectedRevision,
          })
          knownFolderRevisions[item.entityId] = Math.max(
            knownFolderRevisions[item.entityId] ?? 0,
            result.revision,
          )
          await options.local.markPushed(
            'folder',
            item.entityId,
            result.revision,
            syncTimestamp,
            item.queuedAt,
            item.changeSeq,
          )
          continue
        }

        if (!item.document) {
          await options.local.markPushed(
            'document',
            item.entityId,
            item.expectedRevision,
            syncTimestamp,
            item.queuedAt,
            item.changeSeq,
          )
          continue
        }

        const deletedAt = item.operation === 'trash' ? item.deletedAt ?? syncTimestamp : null
        const upsertResult = await pushDocumentWithAssets(
          item.document,
          deletedAt,
          item.expectedRevision,
        )

        if (upsertResult.status === 'ok') {
          knownDocRevisions[item.entityId] = Math.max(
            knownDocRevisions[item.entityId] ?? 0,
            upsertResult.revision,
          )
          await options.local.markPushed(
            'document',
            item.entityId,
            upsertResult.revision,
            syncTimestamp,
            item.queuedAt,
            item.changeSeq,
          )
        } else {
          pendingConflictResolutions.push({
            item,
            localDocument: item.document,
            serverRevision: upsertResult.serverRevision,
            serverDocument: upsertResult.serverDocument,
            serverDeletedAt: upsertResult.serverDeletedAt,
          })
        }
      } catch (error) {
        hadError = errorToMessage(error)
        await options.local.markError(item.entityType, item.entityId, hadError)
      }
    }

    // 2. Pull remote changes from other computers (never overwriting pending local edits or self-echoes)
    try {
      emit({
        ...snapshot,
        status: 'syncing',
        progress: { phase: 'pull', completed: 0, total: 0 },
      })
      const pulled = await options.remote.pullChanges(initialState.lastPullAt)
      const postPushState = await options.local.getLocalState()

      for (const [docId, rev] of Object.entries(postPushState.documentRevisions)) {
        knownDocRevisions[docId] = Math.max(knownDocRevisions[docId] ?? 0, rev)
      }
      for (const [folderId, rev] of Object.entries(postPushState.folderRevisions)) {
        knownFolderRevisions[folderId] = Math.max(knownFolderRevisions[folderId] ?? 0, rev)
      }

      const livePendingDocs = new Map<string, SyncOutboxItem>()
      const livePendingFolders = new Map<string, SyncOutboxItem>()
      for (const entry of postPushState.outbox) {
        if (entry.entityType === 'document') {
          livePendingDocs.set(entry.entityId, entry)
        } else if (entry.entityType === 'folder') {
          livePendingFolders.set(entry.entityId, entry)
        }
      }

      const conflictRemoteDocs: RemoteSyncDocument[] = []
      const conflictCopiesToSave: SummaryDocument[] = []

      for (const conflict of pendingConflictResolutions) {
        const liveOutbox = livePendingDocs.get(conflict.item.entityId)
        const outboxAdvanced =
          liveOutbox !== undefined &&
          (liveOutbox.queuedAt !== conflict.item.queuedAt ||
            (conflict.item.changeSeq !== undefined &&
              liveOutbox.changeSeq !== conflict.item.changeSeq))
        // If the user kept capturing into this document while the conflicted push was in flight,
        // skip overwriting it now and let the follow-up sync preserve all latest captures cleanly.
        if (outboxAdvanced) continue

        const copyId = createId()
        const copyTitle = formatConflictTitle(conflict.localDocument.title, syncTimestamp)
        const conflictCopy: SummaryDocument = {
          ...conflict.localDocument,
          id: copyId,
          title: copyTitle,
          updatedAt: syncTimestamp,
        }
        conflictCopiesToSave.push(conflictCopy)
        if (conflict.serverDocument) {
          const hydratedServerBlocks = await hydrateDocumentAssets(
            conflict.serverDocument.blocks,
            async (hash) => {
              const downloaded = await options.remote.downloadAsset(userId, hash)
              return downloaded ? encodeBytesToDataUrl(downloaded.bytes, downloaded.mimeType) : null
            },
          )
          conflictRemoteDocs.push({
            document: { ...conflict.serverDocument, blocks: hydratedServerBlocks },
            revision: conflict.serverRevision,
            deletedAt: conflict.serverDeletedAt,
            expectedOutboxQueuedAt: conflict.item.queuedAt,
            expectedOutboxChangeSeq: conflict.item.changeSeq,
          })
        }
        detectedConflicts.push({
          id: `${conflict.item.entityId}:${copyId}`,
          originalDocumentId: conflict.item.entityId,
          originalTitle: conflict.serverDocument?.title ?? conflict.localDocument.title,
          conflictCopyId: copyId,
          conflictCopyTitle: copyTitle,
          detectedAt: syncTimestamp,
        })
      }

      const conflictServerIds = new Set(conflictRemoteDocs.map((doc) => doc.document.id))
      const filteredRemoteFolders = pulled.folders.filter((folder) => {
        if (livePendingFolders.has(folder.id)) return false
        const knownRev = knownFolderRevisions[folder.id] ?? 0
        return folder.revision > knownRev
      })

      const hydratedRemoteDocs: RemoteSyncDocument[] = []
      for (const remoteDoc of pulled.documents) {
        if (conflictServerIds.has(remoteDoc.document.id)) continue
        if (livePendingDocs.has(remoteDoc.document.id)) continue
        const localKnownRev = knownDocRevisions[remoteDoc.document.id] ?? 0
        if (remoteDoc.revision <= localKnownRev) continue
        const hydratedBlocks = await hydrateDocumentAssets(
          remoteDoc.document.blocks,
          async (hash) => {
            const downloaded = await options.remote.downloadAsset(userId, hash)
            return downloaded ? encodeBytesToDataUrl(downloaded.bytes, downloaded.mimeType) : null
          },
        )
        hydratedRemoteDocs.push({
          ...remoteDoc,
          document: { ...remoteDoc.document, blocks: hydratedBlocks },
        })
      }

      const combinedDocs = [...conflictRemoteDocs, ...hydratedRemoteDocs]
      if (
        filteredRemoteFolders.length > 0 ||
        combinedDocs.length > 0 ||
        conflictCopiesToSave.length > 0
      ) {
        latestLibrary = await options.local.applyRemoteBatch({
          folders: filteredRemoteFolders,
          documents: combinedDocs,
          conflictCopies: conflictCopiesToSave,
          syncedAt: syncTimestamp,
        })
      }

      // Immediately push any newly generated conflict copies so both versions exist safely in cloud too.
      for (const copy of conflictCopiesToSave) {
        try {
          const pushedCopy = await pushDocumentWithAssets(copy, null, 0)
          if (pushedCopy.status === 'ok') {
            await options.local.markPushed('document', copy.id, pushedCopy.revision, syncTimestamp)
          }
        } catch (error) {
          hadError = errorToMessage(error)
          await options.local.markError('document', copy.id, hadError)
        }
      }
    } catch (error) {
      hadError = errorToMessage(error)
    }

    const finalState = await options.local.getLocalState()
    const finalStatus: CloudSyncStatus = hadError
      ? isOnline()
        ? 'error'
        : 'offline'
      : detectedConflicts.length > 0
        ? 'conflict'
        : finalState.outbox.length > 0
          ? 'pending'
          : 'synced'

    emit({
      status: finalStatus,
      accountId: finalState.accountId,
      pendingCount: finalState.outbox.length,
      lastSyncedAt: hadError ? finalState.lastPullAt ?? snapshot.lastSyncedAt : syncTimestamp,
      lastError: hadError,
      conflicts: detectedConflicts,
      legacyDocuments: finalState.legacyDocuments,
      progress: null,
    })

    return { snapshot, library: latestLibrary }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    refreshLocalState,
    async syncNow() {
      if (inFlight) return inFlight
      inFlight = runSync().finally(() => {
        inFlight = null
      })
      return inFlight
    },
    dismissConflict(conflictId: string) {
      const remaining = snapshot.conflicts.filter((conflict) => conflict.id !== conflictId)
      const nextStatus: CloudSyncStatus =
        remaining.length > 0
          ? 'conflict'
          : snapshot.pendingCount > 0
            ? isOnline()
              ? 'pending'
              : 'offline'
            : snapshot.accountId
              ? 'synced'
              : 'local_only'
      emit({
        ...snapshot,
        status: nextStatus,
        conflicts: remaining,
      })
    },
  }
}

// --- Concrete Adapters ---

export async function setActiveSyncAccount(userId: string | null): Promise<LocalSyncState> {
  if (!isTauri()) {
    return {
      accountId: userId,
      outbox: [],
      documentRevisions: {},
      folderRevisions: {},
      lastPullAt: null,
      legacyDocuments: [],
    }
  }
  return invoke<LocalSyncState>('set_active_sync_account', { userId })
}

export async function migrateLegacyDocuments(ids: string[]): Promise<LibraryState> {
  if (!isTauri()) {
    throw new Error('A migração de resumos locais exige o aplicativo desktop.')
  }
  return invoke<LibraryState>('migrate_legacy_documents', { ids })
}

export function createTauriCloudSyncLocalAdapter(): CloudSyncLocalAdapter {
  return {
    async getLocalState() {
      if (!isTauri()) {
        return {
          accountId: null,
          outbox: [],
          documentRevisions: {},
          folderRevisions: {},
          lastPullAt: null,
          legacyDocuments: [],
        }
      }
      return invoke<LocalSyncState>('get_sync_local_state')
    },
    async markPushed(entityType, entityId, revision, syncedAt, expectedQueuedAt, expectedChangeSeq) {
      if (!isTauri()) return
      await invoke('mark_sync_pushed', {
        entityType,
        entityId,
        revision,
        syncedAt,
        expectedQueuedAt: expectedQueuedAt ?? null,
        expectedChangeSeq: expectedChangeSeq ?? null,
      })
    },
    async markError(entityType, entityId, errorMessage) {
      if (!isTauri()) return
      await invoke('mark_sync_error', { entityType, entityId, errorMessage })
    },
    async applyRemoteBatch(batch) {
      return invoke<LibraryState>('apply_remote_sync_batch', { batch })
    },
  }
}

type SupabaseDocRow = {
  id: string
  title: string
  folder_id: string | null
  content: SummaryDocument['blocks']
  revision: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}

type SupabaseFolderRow = {
  id: string
  name: string
  revision: number
  deleted_at: string | null
}

export function createSupabaseCloudSyncRemoteAdapter(): CloudSyncRemoteAdapter {
  const assetCache = new Map<string, { bytes: Uint8Array; mimeType: string }>()

  return {
    async uploadAsset(userId, asset) {
      const client = getSupabaseClient()
      const storagePath = `${userId}/${asset.hash}.${asset.extension}`

      const { error: uploadError } = await client.storage
        .from('document-assets')
        .upload(storagePath, asset.bytes, {
          contentType: asset.mimeType,
          upsert: true,
        })
      if (uploadError) {
        throw new Error(`Falha ao enviar imagem para a nuvem: ${uploadError.message}`)
      }

      const { error: metaError } = await client
        .schema('cloud_sync')
        .from('assets')
        .upsert(
          {
            user_id: userId,
            hash: asset.hash,
            storage_path: storagePath,
            mime_type: asset.mimeType,
            byte_size: asset.bytes.byteLength,
          },
          { onConflict: 'user_id,hash', ignoreDuplicates: true },
        )
      if (metaError) {
        throw new Error(`Falha ao registrar imagem na nuvem: ${metaError.message}`)
      }
    },

    async downloadAsset(userId, hash) {
      const cacheKey = `${userId}:${hash}`
      const cached = assetCache.get(cacheKey)
      if (cached) return cached

      const client = getSupabaseClient()
      const { data: meta, error: metaError } = await client
        .schema('cloud_sync')
        .from('assets')
        .select('storage_path, mime_type')
        .eq('user_id', userId)
        .eq('hash', hash)
        .maybeSingle()

      if (metaError || !meta) return null

      const { data: blob, error: downloadError } = await client.storage
        .from('document-assets')
        .download(meta.storage_path as string)

      if (downloadError || !blob) return null

      const bytes = new Uint8Array(await blob.arrayBuffer())
      const result = { bytes, mimeType: (meta.mime_type as string) || 'image/png' }
      assetCache.set(cacheKey, result)
      return result
    },

    async upsertFolder(input) {
      const client = getSupabaseClient()
      const { data, error } = await client.schema('cloud_sync').rpc('upsert_folder', {
        p_id: input.id,
        p_name: input.name,
        p_updated_at: input.updatedAt,
        p_deleted_at: input.deletedAt,
        p_expected_revision: input.expectedRevision,
      })
      if (error) {
        throw new Error(`Falha ao sincronizar pasta: ${error.message}`)
      }
      const payload = data as { status: 'ok'; revision: number }
      return { status: 'ok', revision: Number(payload.revision) }
    },

    async upsertDocument(input) {
      const client = getSupabaseClient()
      const { data, error } = await client.schema('cloud_sync').rpc('upsert_document', {
        p_id: input.document.id,
        p_title: input.document.title,
        p_folder_id: input.document.folderId ?? null,
        p_content: input.document.blocks,
        p_created_at: input.document.createdAt,
        p_updated_at: input.document.updatedAt,
        p_deleted_at: input.deletedAt,
        p_expected_revision: input.expectedRevision,
      })
      if (error) {
        throw new Error(`Falha ao sincronizar resumo: ${error.message}`)
      }
      const payload = data as {
        status: 'ok' | 'conflict'
        revision?: number
        updated_at?: string
        server_revision?: number
        server_document?: SupabaseDocRow
      }
      if (payload.status === 'ok') {
        return {
          status: 'ok',
          revision: Number(payload.revision ?? input.expectedRevision + 1),
          updatedAt: payload.updated_at ?? input.document.updatedAt,
        }
      }
      const serverRow = payload.server_document
      return {
        status: 'conflict',
        serverRevision: Number(payload.server_revision ?? serverRow?.revision ?? 0),
        serverDocument: serverRow
          ? {
              id: serverRow.id,
              title: serverRow.title,
              folderId: serverRow.folder_id,
              blocks: Array.isArray(serverRow.content) ? serverRow.content : [],
              createdAt: serverRow.created_at,
              updatedAt: serverRow.updated_at,
            }
          : null,
        serverDeletedAt: serverRow?.deleted_at ?? null,
      }
    },

    async pullChanges(since) {
      const client = getSupabaseClient()
      let foldersQuery = client
        .schema('cloud_sync')
        .from('folders')
        .select('id, name, revision, deleted_at, updated_at')
      let docsQuery = client
        .schema('cloud_sync')
        .from('documents')
        .select('id, title, folder_id, content, revision, created_at, updated_at, deleted_at')

      if (since) {
        foldersQuery = foldersQuery.gte('updated_at', since)
        docsQuery = docsQuery.gte('updated_at', since)
      }

      const [foldersRes, docsRes] = await Promise.all([foldersQuery, docsQuery])
      if (foldersRes.error) {
        throw new Error(`Falha ao buscar pastas na nuvem: ${foldersRes.error.message}`)
      }
      if (docsRes.error) {
        throw new Error(`Falha ao buscar resumos na nuvem: ${docsRes.error.message}`)
      }

      const folders: RemoteSyncFolder[] = ((foldersRes.data ?? []) as SupabaseFolderRow[]).map(
        (row) => ({
          id: row.id,
          name: row.name,
          revision: Number(row.revision),
          deletedAt: row.deleted_at,
        }),
      )

      const documents: RemoteSyncDocument[] = ((docsRes.data ?? []) as SupabaseDocRow[]).map(
        (row) => ({
          revision: Number(row.revision),
          deletedAt: row.deleted_at,
          document: {
            id: row.id,
            title: row.title,
            folderId: row.folder_id,
            blocks: Array.isArray(row.content) ? row.content : [],
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          },
        }),
      )

      return { folders, documents }
    },
  }
}
