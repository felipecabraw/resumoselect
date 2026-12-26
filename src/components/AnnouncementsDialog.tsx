import { useMemo, useState } from 'react'
import { ArrowsClockwise, Bell, Megaphone, PushPin, Sparkle, Wrench } from '@phosphor-icons/react'

import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  type AnnouncementCategory,
  type AnnouncementItem,
} from '../lib/announcements'
import { Modal } from './Modal'

type FilterTab = 'all' | 'atualizacao' | 'aviso'

function formatAnnouncementDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function CategoryIcon({ category }: { category: AnnouncementCategory }) {
  switch (category) {
    case 'atualizacao':
      return <Sparkle aria-hidden="true" size={14} weight="fill" />
    case 'manutencao':
      return <Wrench aria-hidden="true" size={14} weight="duotone" />
    case 'novidade':
      return <Megaphone aria-hidden="true" size={14} weight="duotone" />
    default:
      return <Bell aria-hidden="true" size={14} weight="duotone" />
  }
}

export function AnnouncementsDialog({
  open,
  items,
  unreadIds,
  loading,
  onRefresh,
  onClose,
}: {
  open: boolean
  items: AnnouncementItem[]
  unreadIds: ReadonlySet<string>
  loading: boolean
  onRefresh: () => void
  onClose: () => void
}) {
  const [filter, setFilter] = useState<FilterTab>('all')

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items
    if (filter === 'atualizacao') return items.filter((item) => item.category === 'atualizacao')
    return items.filter((item) => item.category !== 'atualizacao')
  }, [filter, items])

  if (!open) return null

  return (
    <Modal
      onClose={onClose}
      title="Avisos e atualizações"
      subtitle="Novidades de cada versão e comunicados oficiais do ResumoSelect"
      className="announcements-modal"
    >
      <div className="announcements-shell">
        <div className="announcements-topbar">
          <p className="announcements-subtitle">
            Acompanhe o que foi corrigido em cada atualização do ResumoSelect e os avisos oficiais
            publicados pelo criador.
          </p>
          <button
            type="button"
            className="announcements-refresh-btn"
            disabled={loading}
            onClick={onRefresh}
            title="Buscar novos avisos"
          >
            <ArrowsClockwise
              aria-hidden="true"
              size={14}
              className={loading ? 'is-spinning' : ''}
            />
            {loading ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>

        <div className="announcements-filters" role="tablist" aria-label="Filtrar avisos">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={filter === 'all' ? 'is-active' : ''}
            onClick={() => setFilter('all')}
          >
            Todos ({items.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'atualizacao'}
            className={filter === 'atualizacao' ? 'is-active' : ''}
            onClick={() => setFilter('atualizacao')}
          >
            Atualizações
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'aviso'}
            className={filter === 'aviso' ? 'is-active' : ''}
            onClick={() => setFilter('aviso')}
          >
            Comunicados
          </button>
        </div>

        <div className="announcements-list">
          {filteredItems.length === 0 ? (
            <div className="announcements-empty">
              <Bell aria-hidden="true" size={22} weight="duotone" />
              <p>Nenhum aviso nesta categoria no momento.</p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const isNew = unreadIds.has(item.id)
              const lines = item.body
                .split(/\r?\n/u)
                .map((line) => line.trim())
                .filter(Boolean)

              return (
                <article
                  key={item.id}
                  className={`announcement-card announcement-card--${item.category} ${
                    isNew ? 'is-unread' : ''
                  }`}
                >
                  <header className="announcement-card-head">
                    <div className="announcement-card-badges">
                      <span className={`announcement-pill announcement-pill--${item.category}`}>
                        <CategoryIcon category={item.category} />
                        {ANNOUNCEMENT_CATEGORY_LABELS[item.category]}
                      </span>
                      {item.version && (
                        <span className="announcement-version">v{item.version.replace(/^v/i, '')}</span>
                      )}
                      {item.pinned && (
                        <span className="announcement-pin">
                          <PushPin aria-hidden="true" size={12} weight="fill" />
                          Fixado
                        </span>
                      )}
                      {isNew && <span className="announcement-new-badge">Novo</span>}
                    </div>
                    <time className="announcement-date" dateTime={item.createdAt}>
                      {formatAnnouncementDate(item.createdAt)}
                    </time>
                  </header>

                  <h3 className="announcement-title">{item.title}</h3>

                  <div className="announcement-body">
                    {lines.map((line, index) => (
                      <p key={`${item.id}-line-${index}`}>{line}</p>
                    ))}
                  </div>
                </article>
              )
            })
          )}
        </div>
      </div>
    </Modal>
  )
}
