import {
  ArrowsClockwise,
  ChartBar,
  CloudCheck,
  DownloadSimple,
  GithubLogo,
  Heart,
  LockKey,
  Pulse,
  SignOut,
  UsersThree,
} from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  eventLabel,
  fetchDashboardMetrics,
  fetchGitHubReleaseStats,
  MetricsAccessDeniedError,
  type DailyMetricPoint,
  type DashboardMetricsSnapshot,
  type GitHubReleaseStats,
} from './metricsData'
import './metrics.css'

type ChartSeriesKey = 'dau' | 'new_installs' | 'pix_clicks' | 'web_downloads'

const CHART_TABS: Array<{ key: ChartSeriesKey; label: string; color: string }> = [
  { key: 'dau', label: 'Ativos/dia (DAU)', color: '#0f766e' },
  { key: 'new_installs', label: 'Novas instalações', color: '#2563eb' },
  { key: 'pix_clicks', label: 'Cliques em Pix', color: '#e11d48' },
  { key: 'web_downloads', label: 'Downloads (site)', color: '#d97706' },
]

const WINDOW_OPTIONS = [7, 30, 90] as const

type Props = {
  userEmail: string | null
  onSignOut: () => void
  embedded?: boolean
}

function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR')
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  return `${parts[2]}/${parts[1]}`
}

function formatRelativeTime(isoTimestamp: string): string {
  const diffSeconds = Math.max(0, Math.round((Date.now() - Date.parse(isoTimestamp)) / 1000))
  if (diffSeconds < 60) return `há ${diffSeconds}s`
  const diffMinutes = Math.round(diffSeconds / 60)
  if (diffMinutes < 60) return `há ${diffMinutes} min`
  const diffHours = Math.round(diffMinutes / 60)
  if (diffHours < 24) return `há ${diffHours}h`
  return new Date(isoTimestamp).toLocaleDateString('pt-BR')
}

export function MetricsDashboard({ userEmail, onSignOut, embedded = false }: Props) {
  const [windowDays, setWindowDays] = useState<(typeof WINDOW_OPTIONS)[number]>(30)
  const [liveRefresh, setLiveRefresh] = useState(true)
  const [chartMetric, setChartMetric] = useState<ChartSeriesKey>('dau')
  const [metrics, setMetrics] = useState<DashboardMetricsSnapshot | null>(null)
  const [github, setGithub] = useState<GitHubReleaseStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [accessDenied, setAccessDenied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    try {
      const [dbSnapshot, ghStats] = await Promise.all([
        fetchDashboardMetrics(windowDays),
        fetchGitHubReleaseStats(),
      ])
      setMetrics(dbSnapshot)
      setGithub(ghStats)
      setAccessDenied(false)
      setError(null)
    } catch (cause) {
      if (cause instanceof MetricsAccessDeniedError) {
        setAccessDenied(true)
        setError(cause.message)
      } else {
        setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as métricas.')
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [windowDays])

  const handleManualRefresh = useCallback(() => {
    setRefreshing(true)
    void loadAll()
  }, [loadAll])

  useEffect(() => {
    let active = true
    void Promise.all([fetchDashboardMetrics(windowDays), fetchGitHubReleaseStats()])
      .then(([dbSnapshot, ghStats]) => {
        if (!active) return
        setMetrics(dbSnapshot)
        setGithub(ghStats)
        setAccessDenied(false)
        setError(null)
      })
      .catch((cause) => {
        if (!active) return
        if (cause instanceof MetricsAccessDeniedError) {
          setAccessDenied(true)
          setError(cause.message)
        } else {
          setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as métricas.')
        }
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
        setRefreshing(false)
      })
    return () => {
      active = false
    }
  }, [windowDays])

  useEffect(() => {
    if (!liveRefresh || accessDenied) return
    const timer = window.setInterval(() => {
      void loadAll()
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [accessDenied, liveRefresh, loadAll])

  const activeChartMeta = useMemo(
    () => CHART_TABS.find((tab) => tab.key === chartMetric) ?? CHART_TABS[0]!,
    [chartMetric],
  )

  if (loading && !metrics && !accessDenied) {
    return (
      <main className="rs-metrics-shell rs-metrics-centered">
        <div className="rs-metrics-status-card">
          <ChartBar aria-hidden="true" size={28} weight="duotone" />
          <h1>Carregando painel de métricas…</h1>
          <p>Consultando telemetria em tempo real e downloads do GitHub Releases.</p>
        </div>
      </main>
    )
  }

  if (accessDenied) {
    return (
      <main className="rs-metrics-shell rs-metrics-centered">
        <div className="rs-metrics-status-card rs-metrics-status-card--denied">
          <LockKey aria-hidden="true" size={30} weight="duotone" />
          <h1>Acesso restrito ao administrador</h1>
          <p>
            A conta conectada ({userEmail ?? 'sem e-mail'}) não tem permissão para visualizar o
            painel interno de métricas do ResumoSelect.
          </p>
          <div className="rs-metrics-status-actions">
            <a className="rs-metrics-btn rs-metrics-btn--secondary" href="#/inicio">
              Voltar ao site
            </a>
            <button type="button" className="rs-metrics-btn rs-metrics-btn--primary" onClick={onSignOut}>
              <SignOut aria-hidden="true" size={15} />
              Trocar de conta
            </button>
          </div>
        </div>
      </main>
    )
  }

  const ov = metrics?.overview
  const ret = metrics?.retention
  const funnel = metrics?.funnel

  const funnelStages = funnel
    ? [
        { label: 'Visitas na landing page', value: funnel.web_visits, color: '#64748b' },
        { label: 'Cliques em Baixar (site)', value: funnel.web_download_clicks, color: '#d97706' },
        { label: 'Novas instalações (app)', value: funnel.new_installations, color: '#2563eb' },
        { label: 'Ativados (captura ou exportação)', value: funnel.activated_installations, color: '#0f766e' },
        { label: 'Conta na nuvem conectada', value: funnel.cloud_linked, color: '#7c3aed' },
        { label: 'Clicaram em Apoiar via Pix', value: funnel.pix_clicked, color: '#e11d48' },
      ]
    : []
  const funnelMax = Math.max(1, ...funnelStages.map((s) => s.value))

  return (
    <div className={embedded ? 'rs-metrics-embedded' : 'rs-metrics-shell'}>
      {embedded ? (
        <div className="rs-metrics-embedded-bar">
          <div className="rs-metrics-title-group">
            <h2>Métricas em tempo real</h2>
            <span className="rs-metrics-live-badge" role="status" aria-live="polite">
              <span className="rs-metrics-live-dot" aria-hidden="true" />
              {formatNumber(ov?.online_now ?? 0)} online agora
            </span>
          </div>

          <div className="rs-metrics-toolbar">
            <div className="rs-metrics-segmented" role="group" aria-label="Período das métricas">
              {WINDOW_OPTIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  className={windowDays === days ? 'is-active' : ''}
                  onClick={() => setWindowDays(days)}
                >
                  {days}d
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`rs-metrics-btn ${liveRefresh ? 'rs-metrics-btn--live' : 'rs-metrics-btn--secondary'}`}
              aria-pressed={liveRefresh}
              onClick={() => setLiveRefresh((v) => !v)}
              title="Atualizar automaticamente a cada 15 segundos"
            >
              <Pulse aria-hidden="true" size={15} weight={liveRefresh ? 'fill' : 'regular'} />
              {liveRefresh ? 'Ao vivo (15s)' : 'Pausado'}
            </button>

            <button
              type="button"
              className="rs-metrics-btn rs-metrics-btn--secondary"
              disabled={refreshing}
              onClick={handleManualRefresh}
            >
              <ArrowsClockwise aria-hidden="true" size={15} className={refreshing ? 'is-spinning' : ''} />
              Atualizar
            </button>
          </div>
        </div>
      ) : (
        <header className="rs-metrics-header">
          <div className="rs-metrics-container rs-metrics-header-inner">
            <div className="rs-metrics-title-group">
              <a className="rs-metrics-brand" href="#/inicio" title="Voltar para a landing page">
                <img src="/app-icon.png" alt="" width={28} height={28} />
                <span>ResumoSelect</span>
              </a>
              <span className="rs-metrics-divider" aria-hidden="true">/</span>
              <h1>Painel de Métricas</h1>
              <span className="rs-metrics-live-badge" role="status" aria-live="polite">
                <span className="rs-metrics-live-dot" aria-hidden="true" />
                {formatNumber(ov?.online_now ?? 0)} online agora
              </span>
            </div>

            <div className="rs-metrics-toolbar">
              <div className="rs-metrics-segmented" role="group" aria-label="Período das métricas">
                {WINDOW_OPTIONS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    className={windowDays === days ? 'is-active' : ''}
                    onClick={() => setWindowDays(days)}
                  >
                    {days}d
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={`rs-metrics-btn ${liveRefresh ? 'rs-metrics-btn--live' : 'rs-metrics-btn--secondary'}`}
                aria-pressed={liveRefresh}
                onClick={() => setLiveRefresh((v) => !v)}
                title="Atualizar automaticamente a cada 15 segundos"
              >
                <Pulse aria-hidden="true" size={15} weight={liveRefresh ? 'fill' : 'regular'} />
                {liveRefresh ? 'Ao vivo (15s)' : 'Pausado'}
              </button>

              <button
                type="button"
                className="rs-metrics-btn rs-metrics-btn--secondary"
                disabled={refreshing}
                onClick={handleManualRefresh}
              >
                <ArrowsClockwise aria-hidden="true" size={15} className={refreshing ? 'is-spinning' : ''} />
                Atualizar
              </button>

              <button
                type="button"
                className="rs-metrics-btn rs-metrics-btn--ghost"
                onClick={onSignOut}
                title={`Sair (${userEmail ?? 'admin'})`}
              >
                <SignOut aria-hidden="true" size={15} />
                Sair
              </button>
            </div>
          </div>
        </header>
      )}

      <main className={embedded ? 'rs-metrics-main rs-metrics-main--embedded' : 'rs-metrics-container rs-metrics-main'}>
        {error && (
          <div className="rs-metrics-alert" role="alert">
            {error}
          </div>
        )}

        {/* Row 1: 5 Core KPI Cards */}
        <section className="rs-kpi-grid" aria-label="Indicadores principais">
          <article className="rs-kpi-card rs-kpi-card--live">
            <header>
              <span>Online em tempo real</span>
              <Pulse aria-hidden="true" size={18} weight="duotone" />
            </header>
            <strong>{formatNumber(ov?.online_now ?? 0)}</strong>
            <small>
              App aberto nos últimos 5 min · {formatNumber(ov?.online_15m ?? 0)} nos últimos 15 min
            </small>
          </article>

          <article className="rs-kpi-card rs-kpi-card--downloads">
            <header>
              <span>Downloads do instalador</span>
              <DownloadSimple aria-hidden="true" size={18} weight="duotone" />
            </header>
            <strong>
              {github && !github.unavailable ? formatNumber(github.totalInstallerDownloads) : '—'}
            </strong>
            <small>
              {github && !github.unavailable
                ? `${formatNumber(github.directInstallerDownloads)} diretos · ${formatNumber(github.updaterInstallerDownloads)} via auto-update`
                : 'GitHub API temporariamente indisponível'}
              {' · '}
              {formatNumber(ov?.web_download_clicks_window ?? 0)} cliques no site ({windowDays}d)
            </small>
          </article>

          <article className="rs-kpi-card rs-kpi-card--active">
            <header>
              <span>Usuários ativos (MAU)</span>
              <UsersThree aria-hidden="true" size={18} weight="duotone" />
            </header>
            <strong>{formatNumber(ov?.mau ?? 0)}</strong>
            <small>
              DAU hoje: {formatNumber(ov?.dau ?? 0)} · WAU (7d): {formatNumber(ov?.wau ?? 0)} ·
              Stickiness: {ov?.stickiness_pct ?? 0}%
            </small>
          </article>

          <article className="rs-kpi-card rs-kpi-card--pix">
            <header>
              <span>Cliques "Apoiar via Pix" (app)</span>
              <Heart aria-hidden="true" size={18} weight="fill" />
            </header>
            <strong>{formatNumber(ov?.pix_app_clicks_total ?? 0)}</strong>
            <small>
              {formatNumber(ov?.pix_app_clicks_window ?? 0)} em {windowDays}d ({formatNumber(ov?.pix_app_unique_window ?? 0)} únicos) ·
              {' '}{formatNumber(ov?.pix_copies_total ?? 0)} cópias Pix · Intenção: {ov?.pix_intent_rate_pct ?? 0}%
            </small>
          </article>

          <article className="rs-kpi-card rs-kpi-card--cloud">
            <header>
              <span>Nuvem & Base Freemium</span>
              <CloudCheck aria-hidden="true" size={18} weight="duotone" />
            </header>
            <strong>{formatNumber(ov?.cloud_accounts_total ?? 0)}</strong>
            <small>
              Contas confirmadas · {ov?.cloud_adoption_pct ?? 0}% das instalações na nuvem ·{' '}
              {formatNumber(ov?.synced_documents_total ?? 0)} resumos sincronizados
            </small>
          </article>
        </section>

        {/* Row 2: Daily Time Series SVG Chart */}
        <section className="rs-panel rs-chart-panel" aria-labelledby="chart-title">
          <div className="rs-panel-head">
            <div>
              <h2 id="chart-title">Evolução diária ({windowDays} dias)</h2>
              <p>Acompanhe crescimento, engajamento diário, cliques em Pix e downloads na landing.</p>
            </div>
            <div className="rs-chart-tabs" role="tablist" aria-label="Série do gráfico">
              {CHART_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={chartMetric === tab.key}
                  className={chartMetric === tab.key ? 'is-active' : ''}
                  onClick={() => setChartMetric(tab.key)}
                >
                  <span className="rs-chart-dot" style={{ background: tab.color }} aria-hidden="true" />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <DailyBarChart
            data={metrics?.daily_series ?? []}
            metricKey={chartMetric}
            color={activeChartMeta.color}
            label={activeChartMeta.label}
          />
        </section>

        {/* Row 3: SaaS Funnel + Retention & Growth */}
        <div className="rs-two-col">
          <section className="rs-panel" aria-labelledby="funnel-title">
            <div className="rs-panel-head">
              <div>
                <h2 id="funnel-title">Funil de conversão ({windowDays}d)</h2>
                <p>Da visita na landing page até a ativação, nuvem e intenção de apoio via Pix.</p>
              </div>
            </div>
            <ol className="rs-funnel-list">
              {funnelStages.map((stage, index) => {
                const prev = index > 0 ? funnelStages[index - 1]!.value : null
                const stepConv = prev && prev > 0 ? Math.round((stage.value / prev) * 100) : null
                const widthPct = Math.max(stage.value > 0 ? 6 : 0, Math.round((stage.value / funnelMax) * 100))
                return (
                  <li key={stage.label} className="rs-funnel-row">
                    <div className="rs-funnel-meta">
                      <span>{stage.label}</span>
                      <strong>
                        {formatNumber(stage.value)}
                        {stepConv !== null && <small> ({stepConv}% etapa ant.)</small>}
                      </strong>
                    </div>
                    <div className="rs-bar-track">
                      <div
                        className="rs-bar-fill"
                        style={{ width: `${widthPct}%`, background: stage.color }}
                      />
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          <section className="rs-panel" aria-labelledby="retention-title">
            <div className="rs-panel-head">
              <div>
                <h2 id="retention-title">Retenção & Saúde SaaS</h2>
                <p>Indicadores de retenção e uso contínuo para embasar futuros recursos Freemium.</p>
              </div>
            </div>

            <div className="rs-subkpi-grid">
              <div className="rs-subkpi">
                <span>Retenção D1</span>
                <strong>{ret?.d1_pct ?? 0}%</strong>
                <small>{formatNumber(ret?.d1_retained ?? 0)} de {formatNumber(ret?.d1_eligible ?? 0)} elegíveis</small>
              </div>
              <div className="rs-subkpi">
                <span>Retenção D7</span>
                <strong>{ret?.d7_pct ?? 0}%</strong>
                <small>{formatNumber(ret?.d7_retained ?? 0)} de {formatNumber(ret?.d7_eligible ?? 0)} elegíveis</small>
              </div>
              <div className="rs-subkpi">
                <span>Stickiness (DAU/MAU)</span>
                <strong>{ov?.stickiness_pct ?? 0}%</strong>
                <small>Meta SaaS saudável: &gt;20%</small>
              </div>
              <div className="rs-subkpi">
                <span>Tempo médio acumulado</span>
                <strong>{ov?.avg_session_minutes ?? 0} min</strong>
                <small>Por instalação ativa</small>
              </div>
              <div className="rs-subkpi">
                <span>Instalações únicas</span>
                <strong>{formatNumber(ov?.total_installations ?? 0)}</strong>
                <small>
                  +{formatNumber(ov?.new_installs_24h ?? 0)} (24h) · +{formatNumber(ov?.new_installs_7d ?? 0)} (7d)
                </small>
              </div>
              <div className="rs-subkpi">
                <span>GitHub Open Source</span>
                <strong>
                  <GithubLogo aria-hidden="true" size={16} /> {formatNumber(github?.stars ?? 0)} ★
                </strong>
                <small>{formatNumber(github?.forks ?? 0)} forks no repositório</small>
              </div>
            </div>
          </section>
        </div>

        {/* Row 4: Feature Adoption (Freemium Blueprint) + Versions & GitHub Releases */}
        <div className="rs-two-col">
          <section className="rs-panel" aria-labelledby="features-title">
            <div className="rs-panel-head">
              <div>
                <h2 id="features-title">Adoção de recursos ({windowDays}d)</h2>
                <p>Quais recursos os estudantes mais usam — guia prático para definir o futuro Freemium.</p>
              </div>
            </div>

            {metrics && metrics.features.length > 0 ? (
              <ul className="rs-feature-list">
                {metrics.features.map((feat) => (
                  <li key={feat.event_name}>
                    <div className="rs-funnel-meta">
                      <span>{eventLabel(feat.event_name)}</span>
                      <strong>
                        {formatNumber(feat.total_events)} usos ·{' '}
                        <small>{formatNumber(feat.unique_installs)} inst. ({feat.adoption_pct}% MAU)</small>
                      </strong>
                    </div>
                    <div className="rs-bar-track">
                      <div
                        className="rs-bar-fill"
                        style={{
                          width: `${Math.min(100, Math.max(4, feat.adoption_pct))}%`,
                          background: feat.event_name === 'pix_button_click' ? '#e11d48' : '#0f766e',
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rs-empty-note">
                Os eventos de uso começam a aparecer assim que usuários abrirem a versão v0.6.3+.
              </p>
            )}
          </section>

          <section className="rs-panel" aria-labelledby="versions-title">
            <div className="rs-panel-head">
              <div>
                <h2 id="versions-title">Versões instaladas & Downloads GitHub</h2>
                <p>Acompanhe a migração do auto-update e os downloads reais por release.</p>
              </div>
            </div>

            <div className="rs-table-stack">
              <h3>Versões ativas (telemetria)</h3>
              {metrics && metrics.versions.length > 0 ? (
                <div className="rs-feed-table-wrap">
                  <table className="rs-table">
                    <thead>
                      <tr>
                        <th>Versão</th>
                        <th>Instalações</th>
                        <th>Ativos 30d</th>
                        <th>Participação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.versions.map((ver) => (
                        <tr key={ver.version}>
                          <td><code>v{ver.version}</code></td>
                          <td>{formatNumber(ver.installations)}</td>
                          <td>{formatNumber(ver.active_30d)}</td>
                          <td>{ver.share_pct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rs-empty-note">Aguardando primeiros heartbeats da v0.6.3+.</p>
              )}

              <h3>Downloads por release (GitHub Releases)</h3>
              {github && github.releases.length > 0 ? (
                <div className="rs-feed-table-wrap">
                  <table className="rs-table">
                    <thead>
                      <tr>
                        <th>Release</th>
                        <th>Direto</th>
                        <th>Auto-update</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {github.releases.map((rel) => (
                        <tr key={rel.tag}>
                          <td><code>{rel.tag}</code></td>
                          <td>{formatNumber(rel.directDownloads)}</td>
                          <td>{formatNumber(rel.updaterDownloads)}</td>
                          <td><strong>{formatNumber(rel.totalDownloads)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rs-empty-note">Sem dados de releases disponíveis agora.</p>
              )}
            </div>
          </section>
        </div>

        {/* Row 5: Live Anonymized Activity Feed */}
        <section className="rs-panel" aria-labelledby="feed-title">
          <div className="rs-panel-head">
            <div>
              <h2 id="feed-title">Atividade anônima recente</h2>
              <p>Últimos 25 eventos registrados em tempo real (sem dados pessoais ou conteúdo de documentos).</p>
            </div>
            {metrics?.generated_at && (
              <span className="rs-generated-at">
                Atualizado às {new Date(metrics.generated_at).toLocaleTimeString('pt-BR')}
              </span>
            )}
          </div>

          {metrics && metrics.recent_events.length > 0 ? (
            <div className="rs-feed-table-wrap">
              <table className="rs-table">
                <thead>
                  <tr>
                    <th>Evento</th>
                    <th>Origem</th>
                    <th>Versão</th>
                    <th>Quando</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.recent_events.map((ev, index) => (
                    <tr key={`${ev.created_at}-${ev.event_name}-${index}`}>
                      <td>{eventLabel(ev.event_name)}</td>
                      <td>
                        <span className={`rs-source-pill rs-source-pill--${ev.source}`}>
                          {ev.source === 'desktop' ? 'App Windows' : 'Landing Page'}
                        </span>
                      </td>
                      <td>{ev.app_version ? <code>v{ev.app_version}</code> : '—'}</td>
                      <td>{formatRelativeTime(ev.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rs-empty-note">Nenhum evento recente registrado ainda.</p>
          )}
        </section>
      </main>
    </div>
  )
}

function DailyBarChart({
  data,
  metricKey,
  color,
  label,
}: {
  data: DailyMetricPoint[]
  metricKey: ChartSeriesKey
  color: string
  label: string
}) {
  if (!data.length) {
    return <p className="rs-empty-note">Sem pontos diários disponíveis para este período.</p>
  }

  const values = data.map((item) => item[metricKey])
  const maxVal = Math.max(1, ...values)
  const totalVal = values.reduce((sum, n) => sum + n, 0)
  const width = 760
  const height = 210
  const padLeft = 34
  const padRight = 24
  const padTop = 18
  const padBottom = 30
  const plotW = width - padLeft - padRight
  const plotH = height - padTop - padBottom
  const step = plotW / data.length
  const barW = Math.max(4, Math.min(26, step * 0.68))
  const labelEvery = data.length <= 10 ? 1 : Math.ceil(data.length / 7)
  const minEndGap = Math.max(2, Math.ceil(labelEvery * 0.65))
  const yTicks = maxVal <= 1
    ? [0, 1]
    : Array.from(new Set([0, Math.round(maxVal / 2), maxVal]))

  return (
    <div className="rs-chart-wrap">
      <div className="rs-chart-summary">
        <span>{label} no período: <strong>{formatNumber(totalVal)}</strong></span>
        <span>Pico diário: <strong>{formatNumber(Math.max(0, ...values))}</strong></span>
      </div>
      <svg
        className="rs-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gráfico de ${label}`}
      >
        {yTicks.map((tickVal) => {
          const ratio = maxVal > 0 ? tickVal / maxVal : 0
          const y = padTop + plotH * (1 - ratio)
          return (
            <g key={tickVal}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="rgba(24, 24, 27, 0.08)"
                strokeDasharray={tickVal === 0 ? undefined : '3 3'}
              />
              <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#71717a">
                {formatNumber(tickVal)}
              </text>
            </g>
          )
        })}

        {data.map((point, index) => {
          const val = point[metricKey]
          const barH = val > 0 ? Math.max(3, (val / maxVal) * plotH) : 1
          const x = padLeft + index * step + (step - barW) / 2
          const y = padTop + plotH - barH
          const lastIndex = data.length - 1
          const showLabel =
            index === 0 ||
            index === lastIndex ||
            (index % labelEvery === 0 && lastIndex - index >= minEndGap)
          return (
            <g key={point.date}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={Math.min(4, barW / 2)}
                fill={val > 0 ? color : 'rgba(24, 24, 27, 0.08)'}
                opacity={val > 0 ? 0.9 : 1}
              >
                <title>{`${formatShortDate(point.date)}: ${formatNumber(val)}`}</title>
              </rect>
              {showLabel && (
                <text
                  x={x + barW / 2}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#71717a"
                >
                  {formatShortDate(point.date)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
