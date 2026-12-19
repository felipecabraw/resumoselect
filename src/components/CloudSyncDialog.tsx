import { ArrowsClockwise, CloudCheck, CloudSlash, CloudWarning, UserCircle, WarningCircle } from '@phosphor-icons/react'
import { useState } from 'react'

import { cloudSyncLabel, type CloudSyncSnapshot } from '../lib/cloudSync'
import { Modal } from './Modal'

type Props = {
  open: boolean
  email: string | null
  snapshot: CloudSyncSnapshot
  onClose: () => void
  onSyncNow: () => Promise<void>
  onOpenDocument: (id: string) => void
  onDismissConflict: (conflictId: string) => void
  onMigrateLegacy: (ids: string[]) => Promise<void>
  onOpenAccount?: () => void
  onRestoreBackup?: () => Promise<void>
}

export function CloudSyncDialog({
  open,
  email,
  snapshot,
  onClose,
  onSyncNow,
  onOpenDocument,
  onDismissConflict,
  onMigrateLegacy,
  onOpenAccount,
  onRestoreBackup,
}: Props) {
  const [selectedLegacy, setSelectedLegacy] = useState<string[]>([])
  const [migrating, setMigrating] = useState(false)
  const [migrationError, setMigrationError] = useState<string | null>(null)

  if (!open) return null

  const legacy = snapshot.legacyDocuments
  const validSelected = selectedLegacy.filter((id) => legacy.some((item) => item.id === id))
  const allLegacySelected = legacy.length > 0 && validSelected.length === legacy.length
  const busy = snapshot.status === 'syncing' || migrating

  const handleMigrate = async () => {
    if (!validSelected.length || busy) return
    setMigrating(true)
    setMigrationError(null)
    try {
      await onMigrateLegacy(validSelected)
      setSelectedLegacy([])
    } catch (error) {
      setMigrationError(
        error instanceof Error ? error.message : 'Não foi possível migrar os resumos selecionados.',
      )
    } finally {
      setMigrating(false)
    }
  }

  return (
    <Modal title="Sincronização na nuvem" busy={busy} onClose={onClose}>
      <div className="cloud-sync-panel">
        <div className="cloud-sync-summary">
          <div className="cloud-sync-status-row">
            {snapshot.status === 'synced' ? (
              <CloudCheck size={20} aria-hidden="true" />
            ) : snapshot.status === 'offline' ? (
              <CloudSlash size={20} aria-hidden="true" />
            ) : snapshot.status === 'conflict' || snapshot.status === 'error' ? (
              <CloudWarning size={20} aria-hidden="true" />
            ) : (
              <ArrowsClockwise size={20} aria-hidden="true" />
            )}
            <div>
              <strong>{cloudSyncLabel(snapshot)}</strong>
              <p>
                {email
                  ? `Conta vinculada: ${email}`
                  : 'Entre na sua conta para sincronizar seus resumos entre computadores.'}
              </p>
            </div>
          </div>

          <dl className="cloud-sync-meta">
            <div>
              <dt>Última sincronização</dt>
              <dd>
                {snapshot.lastSyncedAt
                  ? new Date(snapshot.lastSyncedAt).toLocaleString('pt-BR')
                  : 'Ainda não sincronizado'}
              </dd>
            </div>
            <div>
              <dt>Alterações pendentes</dt>
              <dd>{snapshot.pendingCount}</dd>
            </div>
          </dl>

          {snapshot.lastError && (
            <p className="cloud-sync-alert" role="alert">
              <WarningCircle size={16} aria-hidden="true" /> {snapshot.lastError}
            </p>
          )}

          {snapshot.accountId ? (
            <div className="dialog-actions">
              <button
                type="button"
                className="confirm-button"
                disabled={busy}
                onClick={() => void onSyncNow()}
              >
                {snapshot.status === 'syncing' ? 'Sincronizando…' : 'Sincronizar agora'}
              </button>
              {onOpenAccount && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => {
                    onClose()
                    onOpenAccount()
                  }}
                >
                  <UserCircle aria-hidden="true" size={15} />
                  Gerenciar conta
                </button>
              )}
              {onRestoreBackup && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => {
                    onClose()
                    void onRestoreBackup()
                  }}
                >
                  Restaurar backup (.json / .sqlite)…
                </button>
              )}
            </div>
          ) : (
            <div className="cloud-sync-cta-card">
              <p>
                O ResumoSelect funciona 100% offline e gratuito sem login. Se quiser abrir os
                mesmos resumos, pastas e imagens em qualquer computador, entre gratuitamente na sua
                conta.
              </p>
              <div className="dialog-actions">
                {onOpenAccount && (
                  <button
                    type="button"
                    className="confirm-button"
                    disabled={busy}
                    onClick={() => {
                      onClose()
                      onOpenAccount()
                    }}
                  >
                    <UserCircle aria-hidden="true" size={16} weight="duotone" />
                    Entrar ou criar conta gratuita
                  </button>
                )}
                {onRestoreBackup && (
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => {
                      onClose()
                      void onRestoreBackup()
                    }}
                  >
                    Restaurar backup (.json / .sqlite)…
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {snapshot.conflicts.length > 0 && (
          <section className="cloud-sync-section" aria-label="Conflitos de edição">
            <h3>Conflitos preservados ({snapshot.conflicts.length})</h3>
            <p>
              Dois computadores editaram o mesmo resumo antes de sincronizar. Nenhuma alteração foi
              perdida: criamos uma cópia de conflito para você revisar.
            </p>
            <ul className="cloud-sync-conflict-list">
              {snapshot.conflicts.map((conflict) => (
                <li key={conflict.id}>
                  <strong>{conflict.originalTitle}</strong>
                  <small>Cópia local preservada: {conflict.conflictCopyTitle}</small>
                  <div className="dialog-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        onOpenDocument(conflict.originalDocumentId)
                        onClose()
                      }}
                    >
                      Abrir original
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        onOpenDocument(conflict.conflictCopyId)
                        onClose()
                      }}
                    >
                      Abrir cópia
                    </button>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => onDismissConflict(conflict.id)}
                    >
                      Marcar como revisado
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {snapshot.accountId && legacy.length > 0 && (
          <section className="cloud-sync-section" aria-label="Migração de resumos locais">
            <h3>Resumos locais deste computador ({legacy.length})</h3>
            <p>
              Escolha quais resumos salvos antes da sincronização você deseja copiar para sua conta.
              Os arquivos originais permanecem preservados neste computador.
            </p>
            <label className="cloud-sync-select-all">
              <input
                type="checkbox"
                checked={allLegacySelected}
                onChange={(event) =>
                  setSelectedLegacy(event.target.checked ? legacy.map((item) => item.id) : [])
                }
              />
              Selecionar todos ({legacy.length})
            </label>
            <ul className="cloud-sync-legacy-list">
              {legacy.map((item) => (
                <li key={item.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={validSelected.includes(item.id)}
                      onChange={(event) =>
                        setSelectedLegacy(
                          event.target.checked
                            ? [...new Set([...validSelected, item.id])]
                            : validSelected.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {item.folderName ? `${item.folderName} · ` : ''}
                        {item.blockCount} bloco(s)
                      </small>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {migrationError && (
              <p className="cloud-sync-alert" role="alert">
                {migrationError}
              </p>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="confirm-button"
                disabled={busy || validSelected.length === 0}
                onClick={() => void handleMigrate()}
              >
                {migrating
                  ? 'Enviando…'
                  : `Enviar ${validSelected.length || ''} selecionado(s) para a conta`.replace('  ', ' ')}
              </button>
            </div>
          </section>
        )}
      </div>
    </Modal>
  )
}
