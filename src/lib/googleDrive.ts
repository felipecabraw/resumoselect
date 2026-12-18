import { invoke } from '@tauri-apps/api/core'
import { isTauri } from './desktop'

export type DriveFile = { id: string; name: string; mimeType: string; webViewLink?: string }
export type DriveStatus = { configured: boolean; email: string | null }
export type DriveFormat = 'portable' | 'docx' | 'pdf'
export async function getDriveStatus(): Promise<DriveStatus> {
  return isTauri() ? invoke('drive_status') : { configured: false, email: null }
}
export async function chooseDriveItem(kind: 'file' | 'folder'): Promise<DriveFile> {
  if (!isTauri()) throw Error('A conexão direta com o Drive está disponível no aplicativo para Windows.')
  return invoke('drive_choose', { kind })
}
export async function openDriveDocument() {
  const file = await chooseDriveItem('file')
  const result = await invoke<{ file: DriveFile; bytes: number[] }>('drive_download', { id: file.id })
  return { bytes: new Uint8Array(result.bytes), name: result.file.name }
}
export async function uploadDriveDocument(folderId: string, file: { name: string; mimeType: string; bytes: Uint8Array }): Promise<DriveFile> {
  return invoke('drive_upload', { folderId, name: file.name, mimeType: file.mimeType, bytes: Array.from(file.bytes) })
}
export async function disconnectDrive() { await invoke('drive_disconnect') }
export async function cancelDrive() { if (isTauri()) await invoke('drive_cancel') }
export function safeDriveLink(value: string | undefined) {
  if (!value) return null
  try { const url = new URL(value); return url.protocol === 'https:' && ['drive.google.com', 'docs.google.com'].includes(url.hostname) ? url.href : null } catch { return null }
}
