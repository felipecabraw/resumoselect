import {
  DownloadSimple,
  FileText,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import type { UpdateStatus } from '../lib/updater'
import type { SummaryDocument } from '../types'

type Props = {
  documents: SummaryDocument[]
  activeId: string | null
  onCreate: () => void
  onDelete: (id: string) => Promise<void> | void
  onRename: (id: string, title: string) => Promise<void> | void
  onSelect: (id: string) => void
  readOnly: boolean
  onCheckUpdate: () => void
  onOpenUpdate: () => void
  updateStatus: UpdateStatus
  updateVersion: string | null
}

export function Sidebar({
  documents,
  activeId,
  onCreate,
  onDelete,
  onRename,
  onSelect,
  readOnly,
  onCheckUpdate,
  onOpenUpdate,
  updateStatus,
  updateVersion,
}: Props) {
  const [renameId, setRenameId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const renameDocument = useMemo(
    () => documents.find((document) => document.id === renameId) ?? null,
    [documents, renameId],
  )
  const deleteDocument = useMemo(
    () => documents.find((document) => document.id === deleteId) ?? null,
    [deleteId, documents],
  )
  const filteredDocuments = useMemo(() => {
    const normalized = deferredQuery.trim().toLocaleLowerCase('pt-BR')
    if (!normalized) return documents
    return documents.filter((document) => {
      const content = document.blocks.flatMap((block) => {
        if (block.kind === 'image') return []
        return [block.content, ...(block.items ?? []).flatMap((item) => item.kind === 'text' ? [item.content] : [])]
      }).join(' ')
      return `${document.title} ${content}`.toLocaleLowerCase('pt-BR').includes(normalized)
    })
  }, [deferredQuery, documents])

  const updateDetected = updateStatus === 'available'
    || updateStatus === 'downloading'
    || updateStatus === 'ready'
  const updateLabel = updateStatus === 'checking'
    ? 'Verificando atualizações…'
    : updateStatus === 'available'
      ? `Atualização ${updateVersion ?? ''} disponível`
      : updateStatus === 'downloading'
        ? 'Baixando atualização…'
        : updateStatus === 'ready'
          ? 'Reiniciar para atualizar'
          : updateStatus === 'error'
            ? 'Não foi possível verificar atualizações. Tentar novamente'
            : 'Verificar atualizações'

  const closeDialog = () => {
    if (isBusy) return
    setRenameId(null)
    setDeleteId(null)
  }

  const openRenameDialog = (document: SummaryDocument) => {
    setDraftTitle(document.title)
    setRenameId(document.id)
  }

  useEffect(() => {
    const openActiveRename = () => {
      if (readOnly) return
      const active = documents.find((document) => document.id === activeId)
      if (active) openRenameDialog(active)
    }
    window.addEventListener('resumoselect:rename', openActiveRename)
    return () => window.removeEventListener('resumoselect:rename', openActiveRename)
  }, [activeId, documents, readOnly])

  useEffect(() => {
    if (!renameDocument && !deleteDocument) return
    const previousFocus = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => {
      const input = dialogRef.current?.querySelector<HTMLInputElement>('input')
      if (input) {
        input.focus()
        input.select()
        return
      }
      dialogRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    })
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isBusy) return
      setRenameId(null)
      setDeleteId(null)
    }
    const trapFocus = (event: KeyboardEvent) => {
      closeOnEscape(event)
      if (event.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')]
      const first = items[0], last = items.at(-1)
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault() }
      if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault() }
    }
    window.addEventListener('keydown', trapFocus)
    return () => { window.removeEventListener('keydown', trapFocus); previousFocus?.focus() }
  }, [deleteDocument, isBusy, renameDocument])

  const submitRename = async () => {
    const nextTitle = draftTitle.trim()
    if (!renameDocument || !nextTitle || nextTitle === renameDocument.title) {
      setRenameId(null)
      return
    }

    setIsBusy(true)
    try {
      await onRename(renameDocument.id, nextTitle)
      setRenameId(null)
    } finally {
      setIsBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteDocument) return

    setIsBusy(true)
    try {
      await onDelete(deleteDocument.id)
      setDeleteId(null)
    } finally {
      setIsBusy(false)
    }
  }

  const renameDialog = renameDocument ? (
    <div className="dialog-layer" role="presentation" onMouseDown={closeDialog}>
      <div
        ref={dialogRef}
        className="app-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-header">
          <div>
            <span className="dialog-kicker">Renomear documento</span>
            <h2 id="rename-title">Defina um nome claro</h2>
          </div>
          <button className="icon-button" onClick={closeDialog} aria-label="Fechar">
            <X aria-hidden="true" size={16} weight="bold" />
          </button>
        </div>

        <label className="field-group">
          <span>Nome do documento</span>
          <input
            autoFocus
            maxLength={80}
            onChange={(event) => setDraftTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submitRename()
              if (event.key === 'Escape') closeDialog()
            }}
            value={draftTitle}
          />
          <small>{draftTitle.trim().length}/80 caracteres</small>
        </label>

        <div className="dialog-actions">
          <button className="secondary-button" onClick={closeDialog} disabled={isBusy}>
            Cancelar
          </button>
          <button className="confirm-button" onClick={submitRename} disabled={isBusy || !draftTitle.trim()}>
            Salvar nome
          </button>
        </div>
      </div>
    </div>
  ) : null

  const deleteDialog = deleteDocument ? (
    <div className="dialog-layer" role="presentation" onMouseDown={closeDialog}>
      <div
        ref={dialogRef}
        className="app-dialog danger-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog-header">
          <div className="dialog-title-row">
            <span className="warning-mark">
            <WarningCircle aria-hidden="true" size={18} weight="duotone" />
            </span>
            <div>
              <span className="dialog-kicker">Apagar documento</span>
              <h2 id="delete-title">Remover dos recentes?</h2>
            </div>
          </div>
          <button className="icon-button" onClick={closeDialog} aria-label="Fechar">
            <X aria-hidden="true" size={16} weight="bold" />
          </button>
        </div>

        <p className="dialog-copy">
          O documento <strong>{deleteDocument.title}</strong> será removido da aplicação. Essa ação não altera arquivos
          que você já exportou.
        </p>

        <div className="dialog-actions">
          <button className="secondary-button" onClick={closeDialog} disabled={isBusy}>
            Cancelar
          </button>
          <button className="delete-button" onClick={confirmDelete} disabled={isBusy}>
            Apagar documento
          </button>
        </div>
      </div>
    </div>
  ) : null

  return (
    <>
      <aside className="sidebar">
      <div className="brand">
        <img className="brand-mark" src="/app-icon.png" alt="" />
        <div>
          <strong>ResumoSelect</strong>
          <span>Captura inteligente</span>
        </div>
      </div>

      <button className="new-button" disabled={readOnly} onClick={onCreate}>
        <Plus aria-hidden="true" size={18} weight="bold" />
        Novo Documento
      </button>

      <label className="sidebar-search">
        <MagnifyingGlass aria-hidden="true" size={15} weight="bold" />
        <input
          aria-label="Buscar nos documentos e resumos"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar documentos"
          type="search"
          value={query}
        />
      </label>

      <nav className="document-list" aria-label="Documentos recentes">
        {documents.length === 0 ? (
          <div className="document-list-empty">
            <FileText aria-hidden="true" size={18} weight="duotone" />
            <span>Nenhum documento recente</span>
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="document-list-empty" role="status">
            <MagnifyingGlass aria-hidden="true" size={18} weight="duotone" />
            <span>Nenhum resultado para “{query}”</span>
          </div>
        ) : (
          filteredDocuments.map((document) => (
            <div className={document.id === activeId ? 'document-row active' : 'document-row'} key={document.id}>
              <button className="document-select" onClick={() => onSelect(document.id)}>
                <FileText aria-hidden="true" size={17} weight="duotone" />
                <span>
                  <strong title={document.title}>{document.title}</strong>
                  <small>{document.blocks.length} blocos</small>
                </span>
              </button>
              <div className="document-actions">
                <button disabled={readOnly} onClick={() => openRenameDialog(document)} title="Renomear documento" aria-label={`Renomear ${document.title}`}>
                  <PencilSimple aria-hidden="true" size={14} weight="bold" />
                </button>
                <button disabled={readOnly} className="danger-action" onClick={() => setDeleteId(document.id)} title="Apagar documento" aria-label={`Apagar ${document.title}`}>
                  <Trash aria-hidden="true" size={14} weight="bold" />
                </button>
              </div>
            </div>
          ))
        )}
      </nav>
      <footer className="creator-credit">
        <div className="creator-credit-line">
          <span>Desenvolvido por <strong>@felipecabraw</strong></span>
          <button
            aria-label={updateLabel}
            className={`creator-update-control creator-update-control--${updateStatus}`}
            disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
            onClick={updateDetected ? onOpenUpdate : onCheckUpdate}
            title={updateLabel}
            type="button"
          >
            <DownloadSimple aria-hidden="true" size={13} weight="bold" />
            <span className="sr-only">{updateLabel}</span>
            {updateDetected && <span className="update-status-dot" aria-hidden="true" />}
          </button>
        </div>
        <small className="creator-version"><img src="/app-icon.png" alt="" width="14" height="14" />v{__APP_VERSION__} · ResumoSelect Pro</small>
      </footer>
      </aside>
      {createPortal(renameDialog, document.body)}
      {createPortal(deleteDialog, document.body)}
    </>
  )
}
