import {
  ArrowSquareOut,
  Bug,
  Command,
  EnvelopeSimple,
  FileText,
  Image,
  ListNumbers,
  MouseMiddleClick,
  SlidersHorizontal,
} from '@phosphor-icons/react'

import {
  openExternalSupportUrl,
  SUPPORT_BUG_PROMPT,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO_URL,
  SUPPORT_TICKET_URL,
} from '../lib/supportContacts'
import { trackDesktopEvent } from '../lib/telemetry'
import type { AppPreferences, ShortcutSettings, SummaryDocument } from '../types'

type Props = {
  activeDocument: SummaryDocument | null
  shortcutsEnabled: boolean
  shortcuts: ShortcutSettings
  preferences: AppPreferences
  status: string
  onOpenPreferences: () => void
}

function analyzeDocument(document: SummaryDocument | null) {
  if (!document) {
    return { words: 0, images: 0, pages: 0, readMinutes: 0 }
  }
  const text = document.blocks
    .flatMap((block) =>
      block.kind === 'text'
        ? [block.content, ...(block.items ?? []).flatMap((item) => (item.kind === 'text' ? [item.content] : []))]
        : [],
    )
    .join(' ')
    .trim()
  const words = text ? text.split(/\s+/u).length : 0
  const images = document.blocks.reduce(
    (total, block) =>
      total +
      (block.kind === 'image'
        ? 1
        : block.kind === 'text'
          ? (block.items ?? []).filter((item) => item.kind === 'image').length
          : 0),
    0,
  )
  const pages = Math.max(1, Math.ceil(words / 520) + Math.floor(images / 3))
  const readMinutes = Math.max(1, Math.ceil(words / 200))
  return { words, images, pages, readMinutes }
}

export function Inspector({
  activeDocument,
  shortcutsEnabled,
  shortcuts,
  preferences,
  status,
  onOpenPreferences,
}: Props) {
  const stats = analyzeDocument(activeDocument)

  return (
    <aside className="inspector" aria-label="Detalhes e atalhos">
      <section className={`shortcut-list ${shortcutsEnabled ? 'is-enabled' : 'is-paused'}`}>
        <div className="inspector-section-heading">
          <h2>Captura</h2>
          <span className={`inspector-status-pill ${shortcutsEnabled ? 'is-enabled' : 'is-paused'}`}>
            <span className="inspector-status-dot" aria-hidden="true" />
            {shortcutsEnabled ? 'Atalhos ativos' : 'Atalhos pausados'}
          </span>
        </div>
        <p className="shortcut-hint">Capture texto ou imagem de qualquer janela aberta.</p>
        <div className="shortcut-rows">
          <ShortcutRow
            icon={<FileText aria-hidden="true" size={14} weight="regular" />}
            label="Texto selecionado"
            tone="text"
            value={shortcuts.text}
          />
          <ShortcutRow
            icon={<MouseMiddleClick aria-hidden="true" size={14} weight="regular" />}
            label="Mouse"
            tone="mouse"
            value={formatShortcut(shortcuts.alternatives.text) ?? 'Desativado'}
          />
          <ShortcutRow
            icon={<Image aria-hidden="true" size={14} weight="regular" />}
            label="Área da tela"
            tone="image"
            value={shortcuts.image}
            alternative={shortcuts.alternatives.image}
          />
          <ShortcutRow
            icon={<ListNumbers aria-hidden="true" size={14} weight="regular" />}
            label="Novo tópico"
            tone="topic"
            value={shortcuts.topic}
            alternative={shortcuts.alternatives.topic}
          />
          <ShortcutRow
            icon={<Command aria-hidden="true" size={14} weight="regular" />}
            label="Desfazer último"
            tone="undo"
            value={shortcuts.undo}
            alternative={shortcuts.alternatives.undo}
          />
        </div>
      </section>

      <section className="document-panel">
        <div className="inspector-section-heading">
          <h2>Análise do resumo</h2>
          <span className="inspector-meta-tag">{topicStyleLabel(preferences.topicStyle)}</span>
        </div>

        <div className="inspector-kpi-grid" aria-label="Métricas do resumo">
          <div className="inspector-kpi">
            <span>Palavras</span>
            <strong>{activeDocument ? stats.words.toLocaleString('pt-BR') : '—'}</strong>
          </div>
          <div className="inspector-kpi">
            <span>Páginas est.</span>
            <strong>{activeDocument ? `~${stats.pages}` : '—'}</strong>
          </div>
          <div className="inspector-kpi">
            <span>Imagens</span>
            <strong>{activeDocument ? stats.images : '—'}</strong>
          </div>
          <div className="inspector-kpi">
            <span>Leitura</span>
            <strong>{activeDocument ? `~${stats.readMinutes} min` : '—'}</strong>
          </div>
        </div>

        <div className="inspector-activity-card">
          <span className="inspector-activity-label">Última atividade</span>
          <p role="status" aria-live="polite" title={status}>
            {status}
          </p>
        </div>
      </section>

      <section className="preferences">
        <button type="button" className="preferences-trigger" onClick={onOpenPreferences}>
          <SlidersHorizontal aria-hidden="true" size={15} weight="regular" />
          Preferências e atalhos
        </button>

        <div className="inspector-support-card" role="region" aria-label="Suporte e reporte de bugs">
          <p className="inspector-support-text">
            <Bug aria-hidden="true" size={14} weight="duotone" />
            <span>{SUPPORT_BUG_PROMPT}</span>
          </p>
          <div className="inspector-support-actions">
            <button
              type="button"
              className="inspector-support-btn inspector-support-btn--ticket"
              onClick={() => {
                void trackDesktopEvent('support_ticket_click', { origin: 'inspector' })
                void openExternalSupportUrl(SUPPORT_TICKET_URL)
              }}
              title="Abrir um ticket de suporte no GitHub"
            >
              <ArrowSquareOut aria-hidden="true" size={13} weight="bold" />
              Abrir ticket
            </button>
            <button
              type="button"
              className="inspector-support-btn inspector-support-btn--mail"
              onClick={() => {
                void trackDesktopEvent('support_email_click', { origin: 'inspector' })
                void openExternalSupportUrl(SUPPORT_MAILTO_URL)
              }}
              title={`Enviar e-mail para ${SUPPORT_EMAIL}`}
            >
              <EnvelopeSimple aria-hidden="true" size={13} weight="duotone" />
              Suporte
            </button>
          </div>
        </div>
      </section>
    </aside>
  )
}

function ShortcutRow({
  icon,
  label,
  tone,
  value,
  alternative,
}: {
  icon: React.ReactNode
  label: string
  tone: 'text' | 'mouse' | 'image' | 'topic' | 'undo'
  value: string
  alternative?: string | null
}) {
  return (
    <div className={`shortcut-row shortcut-row--${tone}`}>
      <span className="shortcut-row-label">
        {icon}
        {label}
      </span>
      <span className="shortcut-values">
        <kbd>{formatShortcut(value) ?? value}</kbd>
        {alternative && <kbd className="shortcut-value-alternative">+ {formatShortcut(alternative) ?? alternative}</kbd>}
      </span>
    </div>
  )
}

function formatShortcut(value: string | null | undefined) {
  if (!value) return null
  return value
    .replace('Mouse: Middle', 'Clique da rodinha')
    .replace('Mouse: Button 4', 'Mouse 4')
    .replace('Mouse: Button 5', 'Mouse 5')
}

function topicStyleLabel(style: AppPreferences['topicStyle']) {
  if (style === 'bullet') return 'Marcadores'
  if (style === 'nominal') return 'Nominal'
  return 'Numérico'
}
