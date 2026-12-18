import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { cancelDrive, chooseDriveItem, disconnectDrive, getDriveStatus, safeDriveLink, uploadDriveDocument, type DriveFile, type DriveFormat, type DriveStatus } from '../lib/googleDrive'

export function DriveDialog({ onClose, prepareFile }: {
  onClose: () => void
  prepareFile: (format: DriveFormat) => Promise<{ bytes: Uint8Array; name: string; mimeType: string }>
}) {
  const [status, setStatus] = useState<DriveStatus | null>(null)
  const [folder, setFolder] = useState<DriveFile | null>(null)
  const [format, setFormat] = useState<DriveFormat>('portable')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<DriveFile | null>(null)
  useEffect(() => { let active = true; void getDriveStatus().then((value) => { if (active) setStatus(value) }).catch((cause) => { if (active) setError(String(cause)) }); return () => { active = false } }, [])
  const choose = async () => {
    setBusy(true); setSaved(null); setError(null); setPhase('Escolha a conta e a pasta no navegador aberto pelo Google.')
    try { setFolder(await chooseDriveItem('folder')); setStatus(await getDriveStatus()) }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false); setPhase('') }
  }
  const link = safeDriveLink(saved?.webViewLink)
  return <Modal title="Salvar uma cópia no Google Drive" onClose={onClose} busy={busy}>
    <p>Para continuar no ResumoSelect de outro computador, salve como <strong>Resumo portátil</strong> e use <strong>Abrir → Google Drive</strong> no outro computador.</p>
    {status && !status.configured && <p role="note">Esta instalação ainda não está configurada para a conexão direta com o Google. Você pode salvar no computador e escolher a pasta do Drive para computador.</p>}
    {status?.email && <p>Conta conectada: <strong>{status.email}</strong></p>}
    <label className="field-group">Formato<select disabled={busy} value={format} onChange={(event) => { setFormat(event.target.value as DriveFormat); setSaved(null) }}><option value="portable">Resumo portátil (.resumoselect) — continuar editando</option><option value="docx">Word (.docx)</option><option value="pdf">PDF — leitura e compartilhamento</option></select></label>
    <div className="drive-destination"><strong>Destino: {folder?.name ?? 'Escolha uma pasta'}</strong><button className="secondary-button" disabled={busy || !status?.configured} onClick={() => { void choose() }}>{folder ? 'Trocar conta ou pasta…' : 'Conectar e escolher pasta…'}</button></div>
    {phase && <p role="status">{phase}</p>}
    {busy && phase.startsWith('Escolha') && <button className="secondary-button" onClick={() => { void cancelDrive() }}>Cancelar espera do Google</button>}
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Cópia salva: <strong>{saved.name}</strong>. {link && <button className="secondary-button" onClick={async () => { const { openUrl } = await import('@tauri-apps/plugin-opener'); await openUrl(link) }}>Abrir no Drive</button>}</p>}
    <p className="preference-hint">Cada envio cria uma nova cópia. Edições feitas em outros computadores não são sincronizadas automaticamente; confira a versão antes de abrir.</p>
    <div className="dialog-actions">
      {status?.email && <button className="secondary-button" disabled={busy} onClick={async () => {
        setBusy(true); setError(null)
        try { await disconnectDrive(); setFolder(null); setSaved(null); setStatus(await getDriveStatus()) }
        catch (cause) { setError(String(cause)) } finally { setBusy(false) }
      }}>Desconectar conta</button>}
      <button autoFocus className="secondary-button" disabled={busy} onClick={onClose}>Fechar</button>
      <button className="confirm-button" disabled={busy || !folder} onClick={async () => {
        if (!folder) return
        setBusy(true); setError(null); setSaved(null); setPhase('Preparando e enviando a cópia para o Google Drive…')
        try { setSaved(await uploadDriveDocument(folder.id, await prepareFile(format))) }
        catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
        finally { setBusy(false); setPhase('') }
      }}>Salvar cópia no Drive</button>
    </div>
  </Modal>
}
