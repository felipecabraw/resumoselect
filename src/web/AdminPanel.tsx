import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  ChartBar,
  CheckCircle,
  Eye,
  EyeSlash,
  LockKey,
  Megaphone,
  PencilSimple,
  Plus,
  PushPin,
  ShieldCheck,
  SignOut,
  Sparkle,
  Trash,
  UserCircle,
  Wrench,
} from '@phosphor-icons/react'

import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  BUILTIN_RELEASE_ANNOUNCEMENTS,
  createAdminAnnouncement,
  deleteAdminAnnouncement,
  fetchAdminAnnouncements,
  updateAdminAnnouncement,
  type AnnouncementCategory,
  type AnnouncementItem,
} from '../lib/announcements'
import { MetricsDashboard } from './MetricsDashboard'
import './admin.css'

export type AdminTab = 'metrics' | 'announcements' | 'modules'

type Props = {
  userEmail: string | null
  isAdmin: boolean
  initialTab?: AdminTab
  onSignOut: () => void
}

const CATEGORIES: AnnouncementCategory[] = ['aviso', 'atualizacao', 'novidade', 'manutencao']

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AdminPanel({
  userEmail,
  isAdmin,
  initialTab = 'metrics',
  onSignOut,
}: Props) {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab)
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([])
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState<AnnouncementCategory>('aviso')
  const [version, setVersion] = useState('')
  const [pinned, setPinned] = useState(false)
  const [published, setPublished] = useState(true)

  const loadAnnouncements = useCallback(async () => {
    if (!isAdmin) return
    setLoadingAnnouncements(true)
    setError(null)
    try {
      const items = await fetchAdminAnnouncements(100)
      setAnnouncements(items)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os avisos.')
    } finally {
      setLoadingAnnouncements(false)
    }
  }, [isAdmin])

  useEffect(() => {
    if (activeTab !== 'announcements' || !isAdmin) return
    let active = true
    void fetchAdminAnnouncements(100)
      .then((items) => {
        if (!active) return
        setAnnouncements(items)
        setError(null)
      })
      .catch((cause) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os avisos.')
      })
    return () => {
      active = false
    }
  }, [activeTab, isAdmin])

  const resetForm = () => {
    setEditingId(null)
    setTitle('')
    setBody('')
    setCategory('aviso')
    setVersion('')
    setPinned(false)
    setPublished(true)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (title.trim().length < 2) {
      setError('Digite um título com pelo menos 2 caracteres.')
      return
    }
    if (body.trim().length < 4) {
      setError('Escreva o conteúdo do aviso com pelo menos 4 caracteres.')
      return
    }

    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        category,
        version: version.trim() || null,
        pinned,
        published,
      }
      if (editingId) {
        const updated = await updateAdminAnnouncement(editingId, payload)
        setAnnouncements((current) =>
          current.map((item) => (item.id === editingId ? updated : item)),
        )
        setFeedback('Aviso atualizado com sucesso.')
      } else {
        const created = await createAdminAnnouncement(payload)
        setAnnouncements((current) => [created, ...current])
        setFeedback(
          created.published
            ? 'Aviso publicado! Já está disponível no ícone de Avisos do aplicativo e na Área do aluno.'
            : 'Rascunho salvo com sucesso.',
        )
      }
      resetForm()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o aviso.')
    } finally {
      setSaving(false)
    }
  }

  const handleStartEdit = (item: AnnouncementItem) => {
    setEditingId(item.id)
    setTitle(item.title)
    setBody(item.body)
    setCategory(item.category)
    setVersion(item.version ?? '')
    setPinned(item.pinned)
    setPublished(item.published)
    setFeedback(null)
    setError(null)
  }

  const handleTogglePublished = async (item: AnnouncementItem) => {
    setBusyId(item.id)
    setError(null)
    setFeedback(null)
    try {
      const updated = await updateAdminAnnouncement(item.id, {
        title: item.title,
        body: item.body,
        category: item.category,
        version: item.version,
        pinned: item.pinned,
        published: !item.published,
      })
      setAnnouncements((current) =>
        current.map((entry) => (entry.id === item.id ? updated : entry)),
      )
      setFeedback(updated.published ? 'Aviso publicado.' : 'Aviso ocultado (rascunho).')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível alterar o status.')
    } finally {
      setBusyId(null)
    }
  }

  const handleTogglePinned = async (item: AnnouncementItem) => {
    setBusyId(item.id)
    setError(null)
    setFeedback(null)
    try {
      const updated = await updateAdminAnnouncement(item.id, {
        title: item.title,
        body: item.body,
        category: item.category,
        version: item.version,
        pinned: !item.pinned,
        published: item.published,
      })
      setAnnouncements((current) =>
        current.map((entry) => (entry.id === item.id ? updated : entry)),
      )
      setFeedback(updated.pinned ? 'Aviso fixado no topo.' : 'Aviso desafixado.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível fixar o aviso.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (item: AnnouncementItem) => {
    setBusyId(item.id)
    setError(null)
    setFeedback(null)
    try {
      await deleteAdminAnnouncement(item.id)
      setAnnouncements((current) => current.filter((entry) => entry.id !== item.id))
      if (editingId === item.id) resetForm()
      setFeedback('Aviso excluído.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível excluir o aviso.')
    } finally {
      setBusyId(null)
    }
  }

  if (!isAdmin) {
    return (
      <main className="rs-admin-shell rs-admin-centered">
        <div className="rs-admin-denied-card">
          <LockKey aria-hidden="true" size={30} weight="duotone" />
          <h1>Acesso restrito ao Painel do Admin</h1>
          <p>
            A conta conectada ({userEmail ?? 'sem e-mail'}) não possui privilégios de criador para
            acessar os recursos administrativos do ResumoSelect.
          </p>
          <div className="rs-admin-denied-actions">
            <a className="rs-admin-btn rs-admin-btn--secondary" href="#/conta">
              Voltar para Área do aluno
            </a>
            <button
              type="button"
              className="rs-admin-btn rs-admin-btn--primary"
              onClick={onSignOut}
            >
              <SignOut aria-hidden="true" size={15} />
              Trocar de conta
            </button>
          </div>
        </div>
      </main>
    )
  }

  return (
    <div className="rs-admin-shell">
      <header className="rs-admin-header">
        <div className="rs-admin-container rs-admin-header-inner">
          <div className="rs-admin-brand-group">
            <a className="rs-admin-brand" href="#/inicio">
              <img src="/app-icon.png" alt="" width={28} height={28} />
              <span>ResumoSelect</span>
            </a>
            <span className="rs-admin-divider" aria-hidden="true">/</span>
            <span className="rs-admin-badge">
              <ShieldCheck aria-hidden="true" size={14} weight="fill" />
              Painel do Admin
            </span>
          </div>

          <div className="rs-admin-header-actions">
            <a className="rs-admin-link-btn" href="#/conta">
              <UserCircle aria-hidden="true" size={16} />
              Área do aluno
            </a>
            <button
              type="button"
              className="rs-admin-link-btn"
              onClick={onSignOut}
              title={`Sair (${userEmail ?? 'admin'})`}
            >
              <SignOut aria-hidden="true" size={15} />
              Sair
            </button>
          </div>
        </div>

        <div className="rs-admin-container">
          <nav className="rs-admin-tabs" role="tablist" aria-label="Recursos do Painel do Admin">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'metrics'}
              className={activeTab === 'metrics' ? 'is-active' : ''}
              onClick={() => setActiveTab('metrics')}
            >
              <ChartBar aria-hidden="true" size={16} weight="duotone" />
              Métricas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'announcements'}
              className={activeTab === 'announcements' ? 'is-active' : ''}
              onClick={() => setActiveTab('announcements')}
            >
              <Bell aria-hidden="true" size={16} weight="duotone" />
              Publicar avisos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'modules'}
              className={activeTab === 'modules' ? 'is-active' : ''}
              onClick={() => setActiveTab('modules')}
            >
              <Wrench aria-hidden="true" size={16} weight="duotone" />
              Expansão do painel
            </button>
          </nav>
        </div>
      </header>

      <div className="rs-admin-container rs-admin-content">
        {activeTab === 'metrics' && (
          <MetricsDashboard embedded userEmail={userEmail} onSignOut={onSignOut} />
        )}

        {activeTab === 'announcements' && (
          <div className="rs-admin-announcements-grid">
            <section className="rs-admin-card" aria-labelledby="admin-announcement-form-title">
              <div className="rs-admin-card-head">
                <div>
                  <span className="rs-admin-eyebrow">Comunicação direta com alunos</span>
                  <h1 id="admin-announcement-form-title">
                    {editingId ? 'Editar aviso publicado' : 'Publicar novo aviso manual'}
                  </h1>
                  <p>
                    Os avisos publicados aqui aparecem automaticamente no ícone de <strong>Avisos</strong>{' '}
                    (ao lado da lua do modo noturno) do aplicativo Windows e na Área do aluno.
                  </p>
                </div>
              </div>

              <form className="rs-admin-form" onSubmit={(event) => { void handleSubmit(event) }}>
                <label className="rs-admin-field">
                  <span>Título do aviso</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={160}
                    placeholder="Ex.: Nova atualização disponível ou comunicado importante"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </label>

                <div className="rs-admin-field-row">
                  <label className="rs-admin-field">
                    <span>Categoria</span>
                    <select
                      value={category}
                      onChange={(event) => setCategory(event.target.value as AnnouncementCategory)}
                    >
                      {CATEGORIES.map((item) => (
                        <option key={item} value={item}>
                          {ANNOUNCEMENT_CATEGORY_LABELS[item]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="rs-admin-field">
                    <span>Versão relacionada (opcional)</span>
                    <input
                      type="text"
                      maxLength={32}
                      placeholder="Ex.: 0.6.4"
                      value={version}
                      onChange={(event) => setVersion(event.target.value)}
                    />
                  </label>
                </div>

                <label className="rs-admin-field">
                  <span>Mensagem do aviso</span>
                  <textarea
                    required
                    minLength={4}
                    maxLength={4000}
                    rows={6}
                    placeholder="Descreva o comunicado, novidade ou correção. Quebras de linha são preservadas."
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                  />
                </label>

                <div className="rs-admin-checks">
                  <label className="rs-admin-check">
                    <input
                      type="checkbox"
                      checked={pinned}
                      onChange={(event) => setPinned(event.target.checked)}
                    />
                    <span>Fixar no topo da lista de avisos</span>
                  </label>

                  <label className="rs-admin-check">
                    <input
                      type="checkbox"
                      checked={published}
                      onChange={(event) => setPublished(event.target.checked)}
                    />
                    <span>Publicar imediatamente para os alunos</span>
                  </label>
                </div>

                {feedback && (
                  <p className="rs-admin-feedback" role="status">
                    <CheckCircle aria-hidden="true" size={16} weight="fill" />
                    {feedback}
                  </p>
                )}
                {error && (
                  <p className="rs-admin-error" role="alert">
                    {error}
                  </p>
                )}

                <div className="rs-admin-form-actions">
                  <button
                    type="submit"
                    className="rs-admin-btn rs-admin-btn--primary"
                    disabled={saving}
                  >
                    <Plus aria-hidden="true" size={16} weight="bold" />
                    {saving
                      ? 'Salvando…'
                      : editingId
                        ? 'Salvar alterações'
                        : 'Publicar aviso'}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      className="rs-admin-btn rs-admin-btn--secondary"
                      onClick={resetForm}
                    >
                      Cancelar edição
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section className="rs-admin-card" aria-labelledby="admin-announcements-list-title">
              <div className="rs-admin-card-head">
                <div>
                  <span className="rs-admin-eyebrow">Histórico no Supabase</span>
                  <h2 id="admin-announcements-list-title">
                    Avisos manuais ({announcements.length})
                  </h2>
                </div>
                <button
                  type="button"
                  className="rs-admin-btn rs-admin-btn--secondary"
                  disabled={loadingAnnouncements}
                  onClick={() => { void loadAnnouncements() }}
                >
                  {loadingAnnouncements ? 'Carregando…' : 'Atualizar lista'}
                </button>
              </div>

              {announcements.length === 0 ? (
                <div className="rs-admin-empty">
                  <Megaphone aria-hidden="true" size={24} weight="duotone" />
                  <p>
                    Nenhum aviso manual publicado ainda. Use o formulário ao lado para enviar um
                    comunicado direto para o aplicativo e a Área do aluno.
                  </p>
                </div>
              ) : (
                <div className="rs-admin-notice-list">
                  {announcements.map((item) => (
                    <article
                      key={item.id}
                      className={`rs-admin-notice-item ${!item.published ? 'is-draft' : ''}`}
                    >
                      <header className="rs-admin-notice-head">
                        <div className="rs-admin-notice-tags">
                          <span className={`rs-admin-tag rs-admin-tag--${item.category}`}>
                            {ANNOUNCEMENT_CATEGORY_LABELS[item.category]}
                          </span>
                          {item.version && (
                            <span className="rs-admin-tag">v{item.version.replace(/^v/i, '')}</span>
                          )}
                          {item.pinned && (
                            <span className="rs-admin-tag rs-admin-tag--pin">Fixado</span>
                          )}
                          {!item.published && (
                            <span className="rs-admin-tag rs-admin-tag--draft">Rascunho</span>
                          )}
                        </div>
                        <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                      </header>

                      <h3>{item.title}</h3>
                      <p className="rs-admin-notice-body">{item.body}</p>

                      <div className="rs-admin-notice-actions">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleStartEdit(item)}
                        >
                          <PencilSimple aria-hidden="true" size={14} />
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => { void handleTogglePinned(item) }}
                        >
                          <PushPin aria-hidden="true" size={14} />
                          {item.pinned ? 'Desafixar' : 'Fixar'}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => { void handleTogglePublished(item) }}
                        >
                          {item.published ? (
                            <EyeSlash aria-hidden="true" size={14} />
                          ) : (
                            <Eye aria-hidden="true" size={14} />
                          )}
                          {item.published ? 'Ocultar' : 'Publicar'}
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          disabled={busyId === item.id}
                          onClick={() => { void handleDelete(item) }}
                        >
                          <Trash aria-hidden="true" size={14} />
                          Excluir
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              <div className="rs-admin-builtin-section">
                <h3>
                  <Sparkle aria-hidden="true" size={15} weight="fill" />
                  Avisos automáticos das versões ({BUILTIN_RELEASE_ANNOUNCEMENTS.length})
                </h3>
                <p>
                  A cada nova atualização do ResumoSelect, o resumo das correções é publicado
                  automaticamente junto ao aplicativo, mesmo quando o aluno está offline.
                </p>
                <ul>
                  {BUILTIN_RELEASE_ANNOUNCEMENTS.map((item) => (
                    <li key={item.id}>
                      <strong>{item.title}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'modules' && (
          <section className="rs-admin-card">
            <span className="rs-admin-eyebrow">Arquitetura expansível</span>
            <h1>Recursos do Painel do Admin</h1>
            <p>
              Este painel exclusivo do criador foi estruturado em abas modulares para receber novos
              recursos administrativos com o tempo sem alterar a experiência da Área do aluno.
            </p>
            <div className="rs-admin-modules-grid">
              <article className="rs-admin-module-tile is-active">
                <ChartBar aria-hidden="true" size={22} weight="duotone" />
                <h3>Métricas em tempo real</h3>
                <p>Online agora, downloads do GitHub, cliques no Pix, retenção D1/D7 e funil.</p>
                <span>Ativo</span>
              </article>
              <article className="rs-admin-module-tile is-active">
                <Bell aria-hidden="true" size={22} weight="duotone" />
                <h3>Central de Avisos</h3>
                <p>Publicação manual de comunicados direto no app desktop e portal web.</p>
                <span>Ativo</span>
              </article>
              <article className="rs-admin-module-tile">
                <Wrench aria-hidden="true" size={22} weight="duotone" />
                <h3>Próximos módulos</h3>
                <p>Espaço pronto para gestão de recursos Freemium, cupons, comunicados e suporte.</p>
                <span>Pronto para expansão</span>
              </article>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
