import { useMemo, useState } from 'react'
import { FileText, Folder, MagnifyingGlass } from '@phosphor-icons/react'

import { searchLibraryDocuments, type GlobalSearchMatch } from '../lib/globalSearch'
import type { LibraryFolder, SummaryDocument } from '../types'
import { Modal } from './Modal'

const KIND_LABELS: Record<GlobalSearchMatch['kind'], string> = {
  title: 'Título',
  topic: 'Tópico',
  item: 'Trecho',
  block: 'Bloco',
  caption: 'Legenda',
}

export function GlobalSearchDialog({
  open,
  documents,
  folders,
  onSelectDocument,
  onClose,
}: {
  open: boolean
  documents: readonly SummaryDocument[]
  folders: readonly LibraryFolder[]
  onSelectDocument: (documentId: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)

  const matches = useMemo(
    () => searchLibraryDocuments(documents, folders, query, 40),
    [documents, folders, query],
  )

  const safeSelectedIndex = matches.length > 0 ? Math.min(selectedIndex, matches.length - 1) : 0

  if (!open) return null

  const openMatch = (match: GlobalSearchMatch) => {
    onSelectDocument(match.documentId)
    onClose()
  }

  return (
    <Modal
      title="Busca global na biblioteca"
      subtitle="Encontre qualquer trecho, súmula, artigo ou tópico em todos os seus resumos (Ctrl + K)"
      onClose={onClose}
      className="global-search-modal"
    >
      <div className="global-search-shell">
        <div className="global-search-input-wrap">
          <MagnifyingGlass aria-hidden="true" size={16} weight="bold" />
          <input
            autoFocus
            type="search"
            value={query}
            placeholder="Digite um termo, súmula, artigo ou assunto…"
            aria-label="Buscar em todos os resumos"
            onChange={(event) => {
              setQuery(event.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={(event) => {
              if (!matches.length) return
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setSelectedIndex((current) => (current + 1) % matches.length)
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setSelectedIndex((current) => (current - 1 + matches.length) % matches.length)
              } else if (event.key === 'Enter') {
                event.preventDefault()
                const chosen = matches[safeSelectedIndex]
                if (chosen) openMatch(chosen)
              }
            }}
          />
          {query.trim() && (
            <span className="global-search-count">
              {matches.length} resultado{matches.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="global-search-results" role="listbox" aria-label="Resultados da busca global">
          {!query.trim() ? (
            <p className="global-search-hint">
              Busca instantânea sem diferenciação de acentos em {documents.length} resumo(s) da sua
              biblioteca. Use as setas ↑/↓ e Enter para abrir direto.
            </p>
          ) : matches.length === 0 ? (
            <p className="global-search-hint">
              Nenhum trecho encontrado para <strong>“{query.trim()}”</strong>.
            </p>
          ) : (
            matches.map((match, index) => (
              <button
                key={match.id}
                type="button"
                role="option"
                aria-selected={index === safeSelectedIndex}
                className={`global-search-row ${index === safeSelectedIndex ? 'is-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(index)}
                onClick={() => openMatch(match)}
              >
                <div className="global-search-row-head">
                  <span className="global-search-doc">
                    <FileText aria-hidden="true" size={14} weight="duotone" />
                    <strong>{match.documentTitle}</strong>
                  </span>
                  <div className="global-search-meta">
                    {match.folderName && (
                      <span className="global-search-folder">
                        <Folder aria-hidden="true" size={12} />
                        {match.folderName}
                      </span>
                    )}
                    <span className="global-search-kind">{KIND_LABELS[match.kind]}</span>
                  </div>
                </div>
                {match.topicTitle && match.kind !== 'topic' && (
                  <small className="global-search-topic">Tópico: {match.topicTitle}</small>
                )}
                <p className="global-search-snippet">{match.snippet}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  )
}
