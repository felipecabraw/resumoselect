import {
  CheckCircle,
  Command,
  FileText,
  Image,
  ListNumbers,
  MouseMiddleClick,
  SlidersHorizontal,
  WarningCircle,
} from '@phosphor-icons/react'

import type { AppPreferences, ShortcutSettings, SummaryDocument } from '../types'

type Props = {
  activeDocument: SummaryDocument | null
  shortcutsEnabled: boolean
  shortcuts: ShortcutSettings
  preferences: AppPreferences
  status: string
  onOpenPreferences: () => void
}

export function Inspector({
  activeDocument,
  shortcutsEnabled,
  shortcuts,
  preferences,
  status,
  onOpenPreferences,
}: Props) {
  return (
    <aside className="inspector">
      <section className="capture-panel">
        <h2>Captura</h2>
        <div className={shortcutsEnabled ? 'status-card enabled' : 'status-card'}>
          {shortcutsEnabled
            ? <CheckCircle aria-hidden="true" size={18} weight="duotone" />
            : <WarningCircle aria-hidden="true" size={18} weight="duotone" />}
          <span>{shortcutsEnabled ? 'Atalhos ativos' : 'Atalhos pausados'}</span>
        </div>
      </section>
      <section className={`shortcut-list ${shortcutsEnabled ? 'is-enabled' : 'is-paused'}`}>
        <div className="inspector-section-heading">
          <h2>Atalhos</h2>
          <span>{shortcutsEnabled ? 'Ativos' : 'Pausados'}</span>
        </div>
        <p className="shortcut-hint">Use as combinações em qualquer janela.</p>
        <ShortcutRow icon={<FileText aria-hidden="true" size={16} weight="duotone" />} label="Texto selecionado" tone="text" value={shortcuts.text} />
        <ShortcutRow icon={<MouseMiddleClick aria-hidden="true" size={16} weight="duotone" />} label="Alternativa para texto" tone="mouse" value={formatShortcut(shortcuts.alternatives.text) ?? 'Desativado'} />
        <ShortcutRow icon={<Image aria-hidden="true" size={16} weight="duotone" />} label="Área da tela" tone="image" value={shortcuts.image} alternative={shortcuts.alternatives.image} />
        <ShortcutRow icon={<ListNumbers aria-hidden="true" size={16} weight="duotone" />} label="Novo tópico" tone="topic" value={shortcuts.topic} alternative={shortcuts.alternatives.topic} />
        <ShortcutRow icon={<Command aria-hidden="true" size={16} weight="duotone" />} label="Desfazer último" tone="undo" value={shortcuts.undo} alternative={shortcuts.alternatives.undo} />
      </section>

      <section className="document-panel">
        <h2>Documento</h2>
        <dl className="metadata">
          <div>
            <dt>Título</dt>
            <dd>{activeDocument?.title ?? 'Sem documento'}</dd>
          </div>
          <div>
            <dt>Blocos</dt>
            <dd>{activeDocument?.blocks.length ?? 0}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd role="status" aria-live="polite" title={status}>{status}</dd>
          </div>
          <div>
            <dt>Tópicos</dt>
            <dd>{topicStyleLabel(preferences.topicStyle)}</dd>
          </div>
        </dl>
      </section>

      <section className="preferences">
        <h2>Preferências</h2>
        <button onClick={onOpenPreferences}>
          <SlidersHorizontal aria-hidden="true" size={16} weight="duotone" />
          Configurar atalhos
        </button>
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
      <span>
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

function topicStyleLabel(value: AppPreferences['topicStyle']) {
  if (value === 'bullet') return 'Bullet points'
  if (value === 'nominal') return 'Nominal'
  return 'Numeral'
}
