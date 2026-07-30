import { CheckCircle2, CircleAlert, Command, Download, FileImage, FileText, ListOrdered, Settings2 } from 'lucide-react'

import type { UpdateStatus } from '../lib/updater'
import type { AppPreferences, ShortcutSettings, SummaryDocument } from '../types'
import { DonationCard } from './Donation'

type Props = {
  activeDocument: SummaryDocument | null
  shortcutsEnabled: boolean
  shortcuts: ShortcutSettings
  preferences: AppPreferences
  status: string
  onOpenPreferences: () => void
  onOpenDonation: () => void
  onCheckUpdate: () => void
  onOpenUpdate: () => void
  updateStatus: UpdateStatus
  updateVersion: string | null
}

export function Inspector({
  activeDocument,
  shortcutsEnabled,
  shortcuts,
  preferences,
  status,
  onOpenPreferences,
  onOpenDonation,
  onCheckUpdate,
  onOpenUpdate,
  updateStatus,
  updateVersion,
}: Props) {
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
          ? 'Atualização pronta para reiniciar'
          : updateStatus === 'error'
            ? 'Falha ao verificar. Tentar novamente'
            : 'Verificar atualizações'
  return (
    <aside className="inspector">
      <section className="capture-panel">
        <h2>Captura</h2>
        <div className={shortcutsEnabled ? 'status-card enabled' : 'status-card'}>
          {shortcutsEnabled ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
          <span>{shortcutsEnabled ? 'Atalhos ativos' : 'Atalhos pausados'}</span>
        </div>
      </section>
      <DonationCard onOpen={onOpenDonation} />

      <section className={`shortcut-list ${shortcutsEnabled ? 'is-enabled' : 'is-paused'}`}>
        <div className="inspector-section-heading">
          <h2>Atalhos</h2>
          <span>{shortcutsEnabled ? 'Ativos' : 'Pausados'}</span>
        </div>
        <p className="shortcut-hint">Use as combinações em qualquer janela.</p>
        <ShortcutRow icon={<FileText size={16} />} label="Texto selecionado" tone="text" value={shortcuts.text} />
        <ShortcutRow icon={<FileImage size={16} />} label="Área da tela" tone="image" value={shortcuts.image} />
        <ShortcutRow icon={<ListOrdered size={16} />} label="Novo tópico" tone="topic" value={shortcuts.topic} />
        <ShortcutRow icon={<Command size={16} />} label="Desfazer último" tone="undo" value={shortcuts.undo} />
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
          <Settings2 size={16} />
          Configurar atalhos
        </button>
        <button
          aria-live="polite"
          className={`update-control update-control--${updateStatus}`}
          disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
          onClick={updateDetected ? onOpenUpdate : onCheckUpdate}
        >
          <span className="update-control-icon">
            <Download size={16} />
            {updateDetected && <span className="update-status-dot" aria-hidden="true" />}
          </span>
          {updateLabel}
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
}: {
  icon: React.ReactNode
  label: string
  tone: 'text' | 'image' | 'topic' | 'undo'
  value: string
}) {
  return (
    <div className={`shortcut-row shortcut-row--${tone}`}>
      <span>
        {icon}
        {label}
      </span>
      <kbd>{value}</kbd>
    </div>
  )
}

function topicStyleLabel(value: AppPreferences['topicStyle']) {
  if (value === 'bullet') return 'Bullet points'
  if (value === 'nominal') return 'Nominal'
  return 'Numeral'
}
