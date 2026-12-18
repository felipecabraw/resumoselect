import { useRef, useState } from 'react'
import { Modal } from './Modal'
import { importDocumentFile, MAX_IMPORT_BYTES, tryReadLibraryBackup, type ImportedDocument } from '../lib/documentTransfer'
import { cancelDrive } from '../lib/googleDrive'
import type { EditableBackup } from '../types'

export function OpenDocumentDialog({
  onClose,
  onImport,
  onOpenBackup,
  onRestoreBackup,
  onDrive,
}: {
  onClose: () => void
  onImport: (value: ImportedDocument) => Promise<void>
  onOpenBackup?: (backup: EditableBackup) => void
  onRestoreBackup?: () => Promise<void>
  onDrive: () => Promise<{ bytes: Uint8Array; name: string } | null>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<ImportedDocument | null>(null)
  const [busy, setBusy] = useState(false)
  const [waitingDrive, setWaitingDrive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const read = async (task: () => Promise<{ bytes: Uint8Array; name: string } | null>, fromDrive = false) => {
    setBusy(true)
    setWaitingDrive(fromDrive)
    setError(null)
    try {
      const file = await task()
      setWaitingDrive(false)
      if (!file) return
      if (!fromDrive && /\.json$/iu.test(file.name) && onOpenBackup) {
        const backup = tryReadLibraryBackup(file.bytes)
        if (backup) {
          onOpenBackup(backup)
          onClose()
          return
        }
      }
      setPending(await importDocumentFile(file.bytes, file.name))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
      setWaitingDrive(false)
    }
  }
  return (
    <Modal title="Abrir um resumo ou restaurar backup" onClose={onClose} busy={busy}>
      <p>
        Abra um <strong>DOCX</strong>, um resumo portátil <strong>.resumoselect</strong> ou um backup{' '}
        <strong>.json / .sqlite</strong> do seu computador, ou escolha um documento no Google Drive.
      </p>
      <div className="dialog-actions">
        <button autoFocus className="secondary-button" disabled={busy} onClick={() => input.current?.click()}>
          Abrir arquivo (.docx, .resumoselect, .json)…
        </button>
        {onRestoreBackup && (
          <button
            className="secondary-button"
            disabled={busy}
            onClick={() => {
              onClose()
              void onRestoreBackup()
            }}
          >
            Restaurar backup (.json / .sqlite)…
          </button>
        )}
        <button className="secondary-button" disabled={busy} onClick={() => { void read(onDrive, true) }}>
          Abrir do Google Drive / Docs…
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".docx,.resumoselect,.json"
        className="sr-only"
        tabIndex={-1}
        aria-label="Arquivo DOCX, ResumoSelect ou Backup JSON"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) {
            void read(async () => {
              if (file.size > MAX_IMPORT_BYTES) throw Error('O arquivo excede 64 MB.')
              return { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name }
            })
          }
        }}
      />
      {busy && <p role="status">Aguardando a escolha ou preparando o documento…</p>}
      {waitingDrive && (
        <button
          className="secondary-button"
          onClick={() => {
            void cancelDrive().catch((cause) => setError(String(cause)))
          }}
        >
          Cancelar espera do Google
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {pending && (
        <section className="import-preview">
          <h2>{pending.document.title}</h2>
          <p>
            {pending.document.blocks.length} blocos
            {pending.folder ? ` · Matéria: ${pending.folder.name}` : ''}
          </p>
          <ul>
            {pending.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <p className="import-text-preview">
            {pending.document.blocks
              .flatMap((block) =>
                block.kind === 'text'
                  ? [block.content, ...(block.items ?? []).flatMap((item) => (item.kind === 'text' ? [item.content] : []))]
                  : [],
              )
              .join('\n')
              .slice(0, 1500)}
          </p>
          <button
            className="confirm-button"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setError(null)
              try {
                await onImport(pending)
                onClose()
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : String(cause))
              } finally {
                setBusy(false)
              }
            }}
          >
            Importar cópia editável
          </button>
        </section>
      )}
      <p className="preference-hint">
        Para transferir toda a biblioteca entre computadores, use Arquivo → Criar backup e depois Restaurar backup (.json, .resumoselect ou .sqlite).
      </p>
    </Modal>
  )
}
