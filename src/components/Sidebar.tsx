import { ArrowsClockwise, CloudCheck, CloudSlash, CloudWarning, DownloadSimple, FileText, Folder, FolderPlus, Heart, MagnifyingGlass, Plus, Trash, UserCircle } from '@phosphor-icons/react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { v7 as uuid } from 'uuid'
import { Modal } from './Modal'
import { cloudSyncLabel, type CloudSyncSnapshot } from '../lib/cloudSync'
import { searchKey, type LibraryOperation } from '../lib/library'
import type { UpdateStatus } from '../lib/updater'
import type { LibraryFolder, SummaryDocument } from '../types'

type Props = {
  documents: SummaryDocument[]; folders: LibraryFolder[]; activeId: string | null
  onCreate: () => void; onOpen: () => void; onTrash: () => void
  onChange: (operation: LibraryOperation) => Promise<void>
  onRename: (id: string, title: string) => Promise<void> | void
  onSelect: (id: string) => void; readOnly: boolean
  onCheckUpdate: () => void; onOpenUpdate: () => void; updateStatus: UpdateStatus; updateVersion: string | null
  cloudSync?: CloudSyncSnapshot; onOpenCloudSync?: () => void
  onOpenAccount?: () => void
  onOpenPixSupport?: () => void
}
type LibraryDialog = { type: 'newFolder' } | { type: 'renameFolder'; folder: LibraryFolder }
  | { type: 'deleteFolder'; folder: LibraryFolder } | { type: 'rename'; document: SummaryDocument }
  | { type: 'trash'; ids: string[] } | { type: 'move'; ids: string[] }

export function Sidebar({ documents, folders, activeId, onCreate, onOpen, onTrash, onChange, onRename, onSelect, readOnly, onCheckUpdate, onOpenUpdate, updateStatus, updateVersion, cloudSync, onOpenCloudSync, onOpenAccount, onOpenPixSupport }: Props) {
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [order, setOrder] = useState<'updated' | 'name'>('updated')
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [dialog, setDialog] = useState<LibraryDialog | null>(null)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const selected = selectedIds.filter((id) => documents.some((document) => document.id === id))
  const openDialog = (next: LibraryDialog, initial = '') => { setDialog(next); setValue(initial); setError(null) }
  const filtered = useMemo(() => {
    const key = searchKey(deferredQuery.trim())
    return documents.filter((document) => {
      const text = document.blocks.flatMap((block) => block.kind === 'image' ? [block.caption ?? '']
        : [block.content, ...(block.items ?? []).map((item) => item.kind === 'text' ? item.content : item.caption ?? '')]).join(' ')
      return !key || searchKey(`${document.title} ${text}`).includes(key)
    }).sort((left, right) => order === 'name' ? left.title.localeCompare(right.title, 'pt-BR') : right.updatedAt.localeCompare(left.updatedAt))
  }, [deferredQuery, documents, order])
  useEffect(() => {
    const rename = () => { const document = documents.find((item) => item.id === activeId); if (document && !readOnly) openDialog({ type: 'rename', document }, document.title) }
    window.addEventListener('resumoselect:rename', rename)
    return () => window.removeEventListener('resumoselect:rename', rename)
  }, [activeId, documents, readOnly])
  const updateDetected = ['available', 'downloading', 'ready'].includes(updateStatus)
  const submit = async () => {
    if (!dialog) return
    setBusy(true); setError(null)
    try {
      if (dialog.type === 'rename') await onRename(dialog.document.id, value.trim())
      if (dialog.type === 'newFolder') await onChange({ type: 'createFolder', id: uuid(), name: value })
      if (dialog.type === 'renameFolder') await onChange({ type: 'renameFolder', id: dialog.folder.id, name: value })
      if (dialog.type === 'deleteFolder') await onChange({ type: 'deleteFolder', id: dialog.folder.id })
      if (dialog.type === 'trash') await onChange({ type: 'trash', ids: dialog.ids })
      if (dialog.type === 'move') await onChange({ type: 'move', ids: dialog.ids, folderId: value || null })
      setDialog(null); setSelectedIds([]); setSelecting(false)
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false) }
  }
  const folderGroups = [{ id: '', name: 'Sem pasta' }, ...folders]
  const title = !dialog ? '' : dialog.type === 'newFolder' ? 'Nova pasta de matéria' : dialog.type === 'renameFolder' ? 'Renomear pasta'
    : dialog.type === 'deleteFolder' ? 'Excluir pasta?' : dialog.type === 'rename' ? 'Renomear documento'
      : dialog.type === 'move' ? `Mover ${dialog.ids.length} documento(s)` : `Enviar ${dialog.ids.length} documento(s) à lixeira?`
  const needsName = dialog && ['newFolder', 'renameFolder', 'rename'].includes(dialog.type)
  return <>
    <aside className="sidebar" aria-label="Biblioteca de resumos">
      <div className="brand"><img className="brand-mark" src="/app-icon.png" alt="" /><div><strong>ResumoSelect</strong><span>Sua biblioteca de estudos</span></div></div>
      <div className="library-primary-actions"><button className="new-button" disabled={readOnly} onClick={onCreate}><Plus aria-hidden="true" size={18} />Novo resumo</button><button className="secondary-button" disabled={readOnly} onClick={onOpen}>Abrir…</button></div>
      <div className="library-heading"><h2>Biblioteca</h2><button className="icon-button" disabled={readOnly} onClick={() => openDialog({ type: 'newFolder' })} aria-label="Criar pasta de matéria" title="Nova pasta"><FolderPlus size={16} aria-hidden="true" /></button></div>
      <label className="sidebar-search"><MagnifyingGlass aria-hidden="true" size={15} /><input aria-label="Buscar título e conteúdo" placeholder="Buscar resumos" type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <div className="library-controls"><label><span className="sr-only">Ordenar</span><select aria-label="Ordenar resumos" value={order} onChange={(event) => setOrder(event.target.value as typeof order)}><option value="updated">Última alteração</option><option value="name">Nome (A–Z)</option></select></label><button className="secondary-button" aria-pressed={selecting} disabled={readOnly} onClick={() => { setSelecting(!selecting); setSelectedIds([]) }}>{selecting ? 'Cancelar' : 'Selecionar'}</button></div>
      {selecting && <div className="library-selection"><strong>{selected.length} selecionado(s)</strong><label><input type="checkbox" checked={filtered.length > 0 && filtered.every((item) => selected.includes(item.id))} onChange={(event) => setSelectedIds(event.target.checked ? [...new Set([...selected, ...filtered.map((item) => item.id)])] : selected.filter((id) => !filtered.some((item) => item.id === id)))} />Selecionar resultados visíveis ({filtered.length})</label><div><button className="secondary-button" disabled={!selected.length} onClick={() => openDialog({ type: 'move', ids: selected })}>Mover…</button><button className="delete-button" disabled={!selected.length} onClick={() => openDialog({ type: 'trash', ids: selected })}>Lixeira</button></div></div>}
      <nav className="document-list" aria-label="Resumos por matéria">
        {!documents.length && <p className="document-list-empty">Crie ou abra um resumo para começar.</p>}
        {documents.length > 0 && !filtered.length && <p className="document-list-empty" role="status">Nenhum resultado para “{query}”.</p>}
        {folderGroups.map((folder) => {
          const group = filtered.filter((document) => (folders.some((item) => item.id === document.folderId) ? document.folderId : '') === folder.id)
          if (!group.length && (query || !folder.id)) return null
          return <details className="library-folder" key={folder.id} open><summary><Folder aria-hidden="true" size={16} /><span>{folder.name}</span><small>{group.length}</small></summary>
            {folder.id && <div className="folder-actions"><button disabled={readOnly} onClick={() => openDialog({ type: 'renameFolder', folder }, folder.name)}>Renomear</button><button disabled={readOnly} onClick={() => openDialog({ type: 'deleteFolder', folder })}>Excluir pasta</button></div>}
            {!group.length && <p className="folder-empty">Pasta vazia. Selecione resumos e use Mover.</p>}
            {group.map((document) => <div className={`document-row ${document.id === activeId ? 'active' : ''}`} key={document.id}>
              {selecting && <input type="checkbox" aria-label={`Selecionar ${document.title}`} checked={selected.includes(document.id)} onChange={(event) => setSelectedIds(event.target.checked ? [...selected, document.id] : selected.filter((id) => id !== document.id))} />}
              <button className="document-select" onClick={() => onSelect(document.id)} aria-current={document.id === activeId ? 'page' : undefined}><FileText size={17} aria-hidden="true" /><span><strong title={document.title}>{document.title}</strong><small>{document.blocks.length} blocos · {new Date(document.updatedAt).toLocaleDateString('pt-BR')}</small></span></button>
              {!selecting && <details className="document-more"><summary aria-label={`Ações de ${document.title}`}>⋯</summary><div><button disabled={readOnly} onClick={() => openDialog({ type: 'rename', document }, document.title)}>Renomear</button><button disabled={readOnly} onClick={() => openDialog({ type: 'move', ids: [document.id] }, document.folderId ?? '')}>Mover</button><button disabled={readOnly} onClick={() => openDialog({ type: 'trash', ids: [document.id] })}>Lixeira</button></div></details>}
            </div>)}
          </details>
        })}
      </nav>
      <div className="sidebar-utility-nav">
        {onOpenPixSupport && (
          <button
            className="library-pix"
            onClick={onOpenPixSupport}
            aria-label="Apoiar o ResumoSelect via Pix"
          >
            <span className="library-pix-icon" aria-hidden="true">
              <Heart size={15} weight="fill" />
            </span>
            <span className="library-pix-copy">
              <strong>Apoiar via Pix</strong>
              <small>Gratuito para estudantes · Contribua</small>
            </span>
          </button>
        )}
        {cloudSync && (onOpenCloudSync || onOpenAccount) && (
          cloudSync.accountId ? (
            <button
              className={`library-sync secondary-button sync-state-${cloudSync.status}`}
              onClick={onOpenCloudSync}
              aria-label={`Sincronização na nuvem: ${cloudSyncLabel(cloudSync)}`}
            >
              {cloudSync.status === 'synced' ? (
                <CloudCheck aria-hidden="true" size={16} weight="duotone" />
              ) : cloudSync.status === 'offline' ? (
                <CloudSlash aria-hidden="true" size={16} />
              ) : cloudSync.status === 'conflict' || cloudSync.status === 'error' ? (
                <CloudWarning aria-hidden="true" size={16} weight="duotone" />
              ) : (
                <ArrowsClockwise aria-hidden="true" size={16} />
              )}
              <span>{cloudSyncLabel(cloudSync)}</span>
              {cloudSync.legacyDocuments.length > 0 && (
                <small className="library-sync-badge" title="Resumos locais disponíveis para migrar">
                  +{cloudSync.legacyDocuments.length}
                </small>
              )}
            </button>
          ) : (
            <button
              className="library-sync library-sync--login secondary-button"
              onClick={onOpenAccount ?? onOpenCloudSync}
              aria-label="Entrar na conta gratuita para sincronizar na nuvem"
            >
              <UserCircle aria-hidden="true" size={16} weight="duotone" />
              <span>Entrar na nuvem</span>
              <small className="library-sync-pill">Opcional</small>
            </button>
          )
        )}
        <button className="library-trash secondary-button" onClick={onTrash}><Trash aria-hidden="true" size={16} />Lixeira de documentos</button>
      </div>
      <footer className="creator-credit"><div className="creator-credit-line"><span>Desenvolvido por <strong>@servidor_ia_br</strong></span><button className="creator-update-control" aria-label={updateDetected ? `Atualização ${updateVersion ?? ''} disponível` : 'Verificar atualizações'} disabled={['checking', 'downloading'].includes(updateStatus)} onClick={updateDetected ? onOpenUpdate : onCheckUpdate}><DownloadSimple aria-hidden="true" size={16} />{updateDetected && <span className="update-status-dot" />}</button></div><small className="creator-version">v{__APP_VERSION__} · Licença MIT</small></footer>
    </aside>
    {dialog && <Modal title={title} busy={busy} onClose={() => setDialog(null)}><form onSubmit={(event) => { event.preventDefault(); void submit() }}>
      {needsName && <label className="field-group">Nome<input autoFocus required maxLength={80} value={value} onChange={(event) => setValue(event.target.value)} /></label>}
      {dialog.type === 'move' && <label className="field-group">Pasta de destino<select autoFocus value={value} onChange={(event) => setValue(event.target.value)}>{folderGroups.map((folder) => <option value={folder.id} key={folder.id}>{folder.name}</option>)}</select></label>}
      {dialog.type === 'trash' && <p>Os documentos poderão ser recuperados na lixeira. Arquivos exportados para o computador ou Drive permanecem no destino.</p>}
      {dialog.type === 'deleteFolder' && <p>Os resumos de <strong>{dialog.folder.name}</strong> serão movidos para <strong>Sem pasta</strong>. Nenhum resumo será excluído.</p>}
      {error && <p role="alert">{error}</p>}<div className="dialog-actions"><button type="button" autoFocus={!needsName && dialog.type !== 'move'} className="secondary-button" disabled={busy} onClick={() => setDialog(null)}>Cancelar</button><button type="submit" className={dialog.type === 'trash' ? 'delete-button' : 'confirm-button'} disabled={busy || Boolean(needsName && !value.trim())}>{busy ? 'Salvando…' : 'Confirmar'}</button></div>
    </form></Modal>}
  </>
}
