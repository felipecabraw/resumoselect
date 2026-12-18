import { useRef, useState } from 'react'
import { Modal } from './Modal'
import { importDocumentFile, MAX_IMPORT_BYTES, type ImportedDocument } from '../lib/documentTransfer'
import { cancelDrive } from '../lib/googleDrive'

export function OpenDocumentDialog({ onClose, onImport, onDrive }: {
  onClose: () => void; onImport: (value: ImportedDocument) => Promise<void>
  onDrive: () => Promise<{ bytes: Uint8Array; name: string } | null>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<ImportedDocument | null>(null)
  const [busy, setBusy] = useState(false)
  const [waitingDrive, setWaitingDrive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const read = async (task: () => Promise<{ bytes: Uint8Array; name: string } | null>, fromDrive = false) => {
    setBusy(true); setWaitingDrive(fromDrive); setError(null)
    try { const file = await task(); setWaitingDrive(false); if (file) setPending(await importDocumentFile(file.bytes, file.name)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false); setWaitingDrive(false) }
  }
  return <Modal title="Abrir um resumo para continuar editando" onClose={onClose} busy={busy}>
    <p>Abra um DOCX ou um arquivo portátil <strong>.resumoselect</strong> do seu computador, ou escolha um documento no Google Drive.</p>
    <div className="dialog-actions">
      <button autoFocus className="secondary-button" disabled={busy} onClick={() => input.current?.click()}>Abrir do computador…</button>
      <button className="secondary-button" disabled={busy} onClick={() => { void read(onDrive, true) }}>Abrir do Google Drive / Docs…</button>
    </div>
    <input ref={input} type="file" accept=".docx,.resumoselect" className="sr-only" tabIndex={-1} aria-label="Arquivo DOCX ou ResumoSelect" disabled={busy} onChange={(event) => {
      const file = event.target.files?.[0]; event.target.value = ''
      if (file) void read(async () => { if (file.size > MAX_IMPORT_BYTES) throw Error('O arquivo excede 64 MB.'); return { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name } })
    }} />
    {busy && <p role="status">Aguardando a escolha ou preparando o documento…</p>}
    {waitingDrive && <button className="secondary-button" onClick={() => { void cancelDrive().catch((cause) => setError(String(cause))) }}>Cancelar espera do Google</button>}
    {error && <p role="alert">{error}</p>}
    {pending && <section className="import-preview"><h2>{pending.document.title}</h2><p>{pending.document.blocks.length} blocos{pending.folder ? ` · Matéria: ${pending.folder.name}` : ''}</p>
      <ul>{pending.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
      <p className="import-text-preview">{pending.document.blocks.flatMap((block) => block.kind === 'text' ? [block.content, ...(block.items ?? []).flatMap((item) => item.kind === 'text' ? [item.content] : [])] : []).join('\n').slice(0, 1500)}</p>
      <button className="confirm-button" disabled={busy} onClick={async () => { setBusy(true); setError(null); try { await onImport(pending); onClose() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) } }}>Importar cópia editável</button>
    </section>}
    <p className="preference-hint">Para preservar tópicos, imagens e organização entre computadores, use Salvar resumo portátil. A importação de DOCX e Google Docs pode simplificar a formatação.</p>
  </Modal>
}
