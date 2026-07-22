import { RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'

import type { DeletedDocumentMetadata } from '../lib/desktop'

type Props = {
  items: DeletedDocumentMetadata[]
  busyId: string | null
  error: string | null
  onClose: () => void
  onDeletePermanently: (id: string) => void
  onRestore: (id: string) => void
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function TrashDialog({ items, busyId, error, onClose, onDeletePermanently, onRestore }: Props) {
  const dialogRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    const first = dialogRef.current?.querySelector<HTMLElement>('button:not(:disabled)')
    first?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyId) onClose()
      if (event.key !== 'Tab' || !dialogRef.current) return
      const controls = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')]
      const start = controls[0]
      const end = controls.at(-1)
      if (!start || !end) return
      if (event.shiftKey && document.activeElement === start) { end.focus(); event.preventDefault() }
      if (!event.shiftKey && document.activeElement === end) { start.focus(); event.preventDefault() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown); previousFocus?.focus() }
  }, [busyId, onClose])

  return (
    <div className="dialog-layer" onMouseDown={() => { if (!busyId) onClose() }}>
      <div ref={dialogRef} className="app-dialog trash-dialog" role="dialog" aria-modal="true" aria-labelledby="trash-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <div><span className="dialog-kicker">Recuperação</span><h2 id="trash-title">Lixeira de documentos</h2></div>
          <button className="icon-button" disabled={Boolean(busyId)} onClick={onClose} aria-label="Fechar">×</button>
        </div>
        <p className="dialog-copy">Restaure um documento excluído ou apague-o definitivamente deste computador.</p>
        {error && <p className="dialog-error" role="alert">{error}</p>}
        {items.length === 0 ? <div className="trash-empty">A lixeira está vazia.</div> : (
          <ol className="trash-list">
            {items.map((item) => (
              <li key={item.id}>
                <div><strong>{item.title}</strong><span>Excluído em {new Date(item.deletedAt).toLocaleString('pt-BR')} · {formatBytes(item.sizeBytes)}</span></div>
                <div className="trash-actions">
                  <button disabled={Boolean(busyId)} onClick={() => onRestore(item.id)}><RotateCcw size={14} /> Restaurar</button>
                  <button className="danger-button" disabled={Boolean(busyId)} onClick={() => {
                    if (window.confirm(`Apagar “${item.title}” definitivamente? Esta ação não pode ser desfeita.`)) onDeletePermanently(item.id)
                  }}><Trash2 size={14} /> Excluir</button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="dialog-actions"><button className="secondary-button" disabled={Boolean(busyId)} onClick={onClose}>{busyId ? 'Processando…' : 'Fechar'}</button></div>
      </div>
    </div>
  )
}
