import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

import type { ShortcutSettings, SummaryDocument } from '../types'

export type CaptureRegion = {
  x: number
  y: number
  width: number
  height: number
}

export type CapturedImage = {
  dataUrl: string
  width: number
  height: number
}

export type CapturedText = {
  text: string
  html?: string | null
}

export const isTauri = () => '__TAURI_INTERNALS__' in window

export async function captureSelectedText() {
  if (!isTauri()) {
    return {
      text: (await navigator.clipboard?.readText?.()) ?? '',
      html: null,
    }
  }

  return invoke<CapturedText>('capture_selected_text')
}

export async function captureScreenshotRegion(region: CaptureRegion) {
  if (!isTauri()) {
    throw new Error('A captura de imagem por área exige o aplicativo desktop.')
  }

  return invoke<{ dataUrl: string; width: number; height: number }>('capture_screenshot_region', {
    region,
  })
}

export async function openImageCaptureOverlay() {
  if (!isTauri()) return false
  await invoke('open_capture_overlay')
  return true
}

export async function getCaptureBackground() {
  if (!isTauri()) return null
  return invoke<CapturedImage | null>('get_capture_background')
}

export async function finishImageCapture(region: CaptureRegion) {
  if (!isTauri()) return false
  await invoke('finish_image_capture', { region })
  return true
}

export async function cancelImageCapture() {
  if (!isTauri()) return false
  await invoke('cancel_image_capture')
  return true
}

export async function setShortcutsEnabled(enabled: boolean, shortcuts?: ShortcutSettings) {
  if (!isTauri()) return
  await invoke('set_shortcuts_enabled', { enabled, shortcuts })
}

export async function playNativeCaptureSound(kind: 'text' | 'image') {
  if (!isTauri()) return false
  await invoke('play_capture_sound', { kind })
  return true
}

export async function loadStoredDocuments() {
  if (!isTauri()) return null
  return invoke<SummaryDocument[]>('load_documents')
}

export async function persistDocument(document: SummaryDocument) {
  if (!isTauri()) return false
  await invoke('save_document_state', { document })
  return true
}

export async function deleteStoredDocument(id: string) {
  if (!isTauri()) return false
  await invoke('delete_document', { id })
  return true
}

export type DeletedDocumentMetadata = {
  id: string
  title: string
  deletedAt: string
  sizeBytes: number
}

/** Lists privacy-minimized metadata for documents currently held in the local recycle bin. */
export async function listDeletedDocuments(): Promise<DeletedDocumentMetadata[]> {
  if (!isTauri()) return []
  return invoke<DeletedDocumentMetadata[]>('list_deleted_documents')
}

/** Restores one local recycle-bin item and returns the complete editable document. */
export async function restoreDeletedDocument(id: string): Promise<SummaryDocument> {
  if (!isTauri()) {
    throw new Error('A lixeira persistente exige o aplicativo desktop.')
  }
  return invoke<SummaryDocument>('restore_deleted_document', { id })
}

/** Permanently removes a recycle-bin item and every retained history snapshot for its id. */
export async function permanentlyDeleteDocument(id: string): Promise<void> {
  if (!isTauri()) {
    throw new Error('A lixeira persistente exige o aplicativo desktop.')
  }
  await invoke('permanently_delete_document', { id })
}

/** Opens a native save dialog and writes every SQLite document to an editable JSON backup. */
export async function exportDocumentsBackup(): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>('export_documents_backup')
}

/** Silently writes an editable JSON backup under the user's Documents folder. */
export type AutomaticBackupResult = {
  createdAt: string
  fileName: string
}

export async function runAutomaticBackup(): Promise<AutomaticBackupResult> {
  if (!isTauri()) {
    throw new Error('O backup automático exige o aplicativo desktop.')
  }
  return invoke<AutomaticBackupResult>('run_automatic_backup')
}

/** Opens a save dialog for a technical report that never includes document content or personal paths. */
export async function exportDiagnosticReport(): Promise<boolean> {
  if (!isTauri()) return false
  return invoke<boolean>('export_diagnostic_report')
}

/** Opens a native JSON backup, validates it and atomically imports all contained documents. */
export async function importDocumentsBackup(): Promise<SummaryDocument[] | null> {
  if (!isTauri()) return null
  return invoke<SummaryDocument[] | null>('import_documents_backup')
}

/** Returns the newest local snapshots first, up to the native retention limit (currently 50). */
export async function loadDocumentHistory(documentId: string): Promise<SummaryDocument[]> {
  if (!isTauri()) return []
  return invoke<SummaryDocument[]>('load_document_history', { documentId })
}

/** Restores an unchanged snapshot returned by loadDocumentHistory. */
export async function restoreDocumentHistory(
  documentId: string,
  snapshot: SummaryDocument,
): Promise<void> {
  if (!isTauri()) {
    throw new Error('O histórico local exige o aplicativo desktop.')
  }
  await invoke('restore_document_history', { documentId, snapshot })
}

export async function saveBinaryFile(bytes: Uint8Array, defaultName: string, filters: string[]) {
  if (!isTauri()) {
    const copy = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(copy).set(bytes)
    const blob = new Blob([copy])
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = defaultName
    anchor.click()
    URL.revokeObjectURL(url)
    return true
  }

  return invoke<boolean>('save_binary_file', {
    bytes: Array.from(bytes),
    defaultName,
    filters,
  })
}

export function onDesktopEvent<T>(event: string, handler: (payload: T) => void) {
  if (!isTauri()) return () => undefined

  let disposed = false
  let dispose: (() => void) | null = null
  listen<T>(event, ({ payload }) => handler(payload)).then((unlisten) => {
    if (disposed) {
      unlisten()
      return
    }
    dispose = unlisten
  })

  return () => {
    disposed = true
    dispose?.()
  }
}
