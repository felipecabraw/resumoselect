import { CheckCircle2, CircleAlert, Command, FileImage, FileText, ListOrdered, Settings2 } from 'lucide-react'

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
}

export function Inspector({ activeDocument, shortcutsEnabled, shortcuts, preferences, status, onOpenPreferences, onOpenDonation }: Props) {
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

      <section className="shortcut-list">
        <h2>Atalhos</h2>
        <ShortcutRow icon={<FileText size={16} />} label="Texto selecionado" value={shortcuts.text} />
        <ShortcutRow icon={<FileImage size={16} />} label="Área da tela" value={shortcuts.image} />
        <ShortcutRow icon={<ListOrdered size={16} />} label="Novo tópico" value={shortcuts.topic} />
        <ShortcutRow icon={<Command size={16} />} label="Desfazer último" value={shortcuts.undo} />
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
      </section>
    </aside>
  )
}

function ShortcutRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="shortcut-row">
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
