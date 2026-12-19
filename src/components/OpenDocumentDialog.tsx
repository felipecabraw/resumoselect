import { CloudArrowDown, Database, FileArrowUp } from '@phosphor-icons/react'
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
    <Modal
      title="Abrir resumo ou restaurar backup"
      subtitle="Importe arquivos do computador, backups completos ou Google Docs"
      onClose={onClose}
      busy={busy}
    >
      <div className="open-doc-options">
        <button
          autoFocus
          type="button"
          className="open-doc-card open-doc-card--file"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <span className="open-doc-card-icon" aria-hidden="true">
            <FileArrowUp size={20} weight="duotone" />
          </span>
          <span className="open-doc-card-copy">
            <strong>Abrir arquivo do computador…</strong>
            <small>DOCX, resumo portátil .resumoselect ou backup .json</small>
          </span>
        </button>

        {onRestoreBackup && (
          <button
            type="button"
            className="open-doc-card open-doc-card--backup"
            disabled={busy}
            onClick={() => {
              onClose()
              void onRestoreBackup()
            }}
          >
            <span className="open-doc-card-icon" aria-hidden="true">
              <Database size={20} weight="duotone" />
            </span>
            <span className="open-doc-card-copy">
              <strong>Restaurar backup da biblioteca…</strong>
              <small>Aceita backups .json, arquivos .resumoselect e bancos .sqlite</small>
            </span>
          </button>
        )}

        <button
          type="button"
          className="open-doc-card open-doc-card--drive"
          disabled={busy}
          onClick={() => {
            void read(onDrive, true)
          }}
        >
          <span className="open-doc-card-icon" aria-hidden="true">
            <CloudArrowDown size={20} weight="duotone" />
          </span>
          <span className="open-doc-card-copy">
            <strong>Abrir do Google Drive / Docs…</strong>
            <small>Importe uma cópia editável direto da sua conta Google</small>
          </span>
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
        Dica: para levar toda a biblioteca para outro computador, entre na nuvem gratuitamente ou use Arquivo → Criar backup.
      </p>
    </Modal>
  )
}
