import { describe, expect, it, vi, beforeEach } from 'vitest'
const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('./desktop', () => ({ isTauri: () => true }))
import { chooseDriveItem, openDriveDocument, safeDriveLink, uploadDriveDocument } from './googleDrive'

beforeEach(() => invoke.mockReset())
describe('Drive integration boundary', () => {
  it('opens the selected native document without exposing provider tokens', async () => {
    invoke.mockResolvedValueOnce({ id: 'file-id' }).mockResolvedValueOnce({ file: { name: 'Aula.docx' }, bytes: [1, 2] })
    const file = await openDriveDocument()
    expect(invoke.mock.calls).toEqual([['drive_choose', { kind: 'file' }], ['drive_download', { id: 'file-id' }]])
    expect(file).toEqual({ name: 'Aula.docx', bytes: new Uint8Array([1, 2]) })
  })
  it('does not send uploads after a cancelled selection', async () => {
    invoke.mockRejectedValueOnce('cancelled')
    await expect(chooseDriveItem('folder')).rejects.toBe('cancelled')
    expect(invoke).toHaveBeenCalledOnce()
  })
  it('sends only the explicit file and folder selection', async () => {
    await uploadDriveDocument('folder', { bytes: new Uint8Array([1]), name: 'Aula.resumoselect', mimeType: 'application/json' })
    expect(invoke).toHaveBeenCalledWith('drive_upload', { folderId: 'folder', bytes: [1], name: 'Aula.resumoselect', mimeType: 'application/json' })
  })
  it('accepts only Google HTTPS links for the open action', () => {
    expect(safeDriveLink('javascript:alert(1)')).toBeNull()
    expect(safeDriveLink('https://drive.google.com.evil.test/file')).toBeNull()
    expect(safeDriveLink('https://drive.google.com/file/d/file-id/view')).toContain('drive.google.com')
  })
})
