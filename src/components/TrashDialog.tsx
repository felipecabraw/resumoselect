import { RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Modal } from './Modal'
import type { DeletedDocumentMetadata } from '../lib/desktop'

type Props = {
  items: DeletedDocumentMetadata[]; busyId: string | null; error: string | null
  onClose: () => void; onDeletePermanently: (id: string) => void; onRestore: (id: string) => void
  onRestoreMany: (ids: string[]) => Promise<void>
}
function formatBytes(bytes: number) { return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB` }

export function TrashDialog({ items, busyId, error, onClose, onDeletePermanently, onRestore, onRestoreMany }: Props) {
  const [selected, setSelected] = useState<string[]>([])
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [batchError, setBatchError] = useState<string | null>(null)
  const busy = Boolean(busyId) || restoring
  const ids = selected.filter((id) => items.some((item) => item.id === id))
  return <>
    <Modal title="Lixeira de documentos" onClose={onClose} busy={busy}>
      <p>Restaure os documentos selecionados ou apague um documento definitivamente deste computador.</p>
      {(error || batchError) && <p role="alert">{error || batchError}</p>}
      {items.length > 0 && <div className="trash-selection"><label><input type="checkbox" disabled={busy} checked={ids.length === items.length} onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.id) : [])} />Selecionar todos ({items.length})</label>
        <button className="secondary-button" disabled={busy || !ids.length} onClick={async () => { setRestoring(true); setBatchError(null); try { await onRestoreMany(ids); setSelected([]) } catch (cause) { setBatchError(cause instanceof Error ? cause.message : String(cause)) } finally { setRestoring(false) } }}>Restaurar selecionados ({ids.length})</button></div>}
      {!items.length ? <p>A lixeira está vazia.</p> : <ol className="trash-list">{items.map((item) => <li key={item.id}>
        <input type="checkbox" aria-label={`Selecionar ${item.title}`} disabled={busy} checked={ids.includes(item.id)} onChange={(event) => setSelected(event.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} />
        <div><strong>{item.title}</strong><span>Excluído em {new Date(item.deletedAt).toLocaleString('pt-BR')} · {formatBytes(item.sizeBytes)}</span></div>
        <div className="trash-actions"><button disabled={busy} onClick={() => onRestore(item.id)}><RotateCcw size={14} aria-hidden="true" />Restaurar</button><button className="danger-button" disabled={busy} onClick={() => setConfirmId(item.id)}><Trash2 size={14} aria-hidden="true" />Excluir</button></div>
      </li>)}</ol>}
      <div className="dialog-actions"><button autoFocus className="secondary-button" disabled={busy} onClick={onClose}>Fechar</button></div>
    </Modal>
    {confirmId && <Modal title="Excluir definitivamente?" onClose={() => setConfirmId(null)} busy={busy}>
      <p>O documento <strong>{items.find((item) => item.id === confirmId)?.title}</strong> e suas versões históricas serão apagados deste computador. Esta ação não pode ser desfeita.</p>
      <div className="dialog-actions"><button autoFocus className="secondary-button" disabled={busy} onClick={() => setConfirmId(null)}>Cancelar</button><button className="delete-button" disabled={busy} onClick={() => { onDeletePermanently(confirmId); setConfirmId(null) }}>Excluir definitivamente</button></div>
    </Modal>}
  </>
}
