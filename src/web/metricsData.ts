import { getSupabaseClient } from '../lib/supabase'

export type DailyMetricPoint = {
  date: string
  dau: number
  new_installs: number
  pix_clicks: number
  web_downloads: number
}

export type VersionDistributionRow = {
  version: string
  installations: number
  active_30d: number
  share_pct: number
}

export type FeatureAdoptionRow = {
  event_name: string
  total_events: number
  unique_installs: number
  adoption_pct: number
}

export type RecentTelemetryEvent = {
  event_name: string
  source: 'desktop' | 'web'
  app_version: string | null
  created_at: string
}

export type DashboardMetricsSnapshot = {
  generated_at: string
  window_days: number
  overview: {
    online_now: number
    online_15m: number
    total_installations: number
    dau: number
    wau: number
    mau: number
    stickiness_pct: number
    new_installs_24h: number
    new_installs_7d: number
    new_installs_30d: number
    cloud_linked_installations: number
    cloud_adoption_pct: number
    cloud_accounts_total: number
    synced_documents_total: number
    avg_session_minutes: number
    pix_app_clicks_total: number
    pix_app_clicks_window: number
    pix_app_unique_window: number
    pix_copies_total: number
    pix_copies_window: number
    pix_intent_rate_pct: number
    web_visits_window: number
    web_download_clicks_total: number
    web_download_clicks_window: number
  }
  retention: {
    d1_eligible: number
    d1_retained: number
    d1_pct: number
    d7_eligible: number
    d7_retained: number
    d7_pct: number
  }
  funnel: {
    web_visits: number
    web_download_clicks: number
    new_installations: number
    activated_installations: number
    cloud_linked: number
    pix_clicked: number
  }
  daily_series: DailyMetricPoint[]
  versions: VersionDistributionRow[]
  features: FeatureAdoptionRow[]
  recent_events: RecentTelemetryEvent[]
}

export type ReleaseDownloadEntry = {
  tag: string
  directDownloads: number
  updaterDownloads: number
  totalDownloads: number
  publishedAt: string
}

export type GitHubReleaseStats = {
  totalInstallerDownloads: number
  directInstallerDownloads: number
  updaterInstallerDownloads: number
  stars: number
  forks: number
  releases: ReleaseDownloadEntry[]
  unavailable: boolean
}

export const EVENT_LABELS: Record<string, string> = {
  app_open: 'Abertura do aplicativo',
  pix_button_click: 'Clique em Apoiar via Pix (app)',
  pix_key_copy: 'Cópia da chave Pix (app)',
  pix_brcode_copy: 'Cópia Pix Copia e Cola (app)',
  capture_text: 'Captura de texto',
  capture_image: 'Recorte de imagem da tela',
  capture_topic: 'Criação de novo tópico',
  ocr_used: 'OCR local (imagem → texto)',
  export_docx: 'Exportação Word (DOCX)',
  export_pdf: 'Exportação PDF',
  export_portable: 'Exportação portátil (.resumoselect)',
  backup_restore: 'Restauração de backup',
  cloud_login_success: 'Login na nuvem conectado',
  support_ticket_click: 'Clique em Abrir ticket (bug)',
  support_email_click: 'Clique em Suporte (e-mail)',
  update_installed: 'Atualização automática instalada',
  web_page_view: 'Visita na landing page',
  web_download_click: 'Clique em Baixar (site)',
  web_pix_key_copy: 'Cópia da chave Pix (site)',
  web_pix_brcode_copy: 'Cópia Pix Copia e Cola (site)',
  web_video_play: 'Reprodução da videoaula (site)',
}

export function eventLabel(name: string): string {
  return EVENT_LABELS[name] ?? name
}

export class MetricsAccessDeniedError extends Error {
  constructor(message = 'Acesso restrito ao administrador do ResumoSelect.') {
    super(message)
    this.name = 'MetricsAccessDeniedError'
  }
}

export async function fetchDashboardMetrics(days: number): Promise<DashboardMetricsSnapshot> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase.schema('telemetry').rpc('get_dashboard_metrics', {
    p_days: days,
  })

  if (error) {
    const code = typeof error.code === 'string' ? error.code : ''
    const message = error.message ?? 'Não foi possível carregar as métricas.'
    if (code === '42501' || /acesso restrito|permission denied|insufficient_privilege/iu.test(message)) {
      throw new MetricsAccessDeniedError(message)
    }
    throw new Error(message)
  }

  return data as DashboardMetricsSnapshot
}

type GitHubReleaseApiItem = {
  tag_name?: string
  draft?: boolean
  published_at?: string
  assets?: Array<{ name?: string; download_count?: number }>
}

function sumInstallerDownloads(assets: GitHubReleaseApiItem['assets']): number {
  if (!Array.isArray(assets)) return 0
  return assets.reduce((sum, asset) => {
    const name = (asset.name ?? '').toLowerCase()
    if (!name.endsWith('.exe') && !name.endsWith('.msi')) return sum
    return sum + (typeof asset.download_count === 'number' ? asset.download_count : 0)
  }, 0)
}

export async function fetchGitHubReleaseStats(): Promise<GitHubReleaseStats> {
  try {
    const [mainReleasesRes, updaterReleasesRes, repoRes] = await Promise.all([
      fetch('https://api.github.com/repos/felipecabraw/resumoselect/releases?per_page=30', {
        headers: { Accept: 'application/vnd.github+json' },
      }),
      fetch('https://api.github.com/repos/felipecabraw/resumoselect-releases/releases?per_page=30', {
        headers: { Accept: 'application/vnd.github+json' },
      }),
      fetch('https://api.github.com/repos/felipecabraw/resumoselect', {
        headers: { Accept: 'application/vnd.github+json' },
      }),
    ])

    if (!mainReleasesRes.ok && !updaterReleasesRes.ok) {
      return {
        totalInstallerDownloads: 0,
        directInstallerDownloads: 0,
        updaterInstallerDownloads: 0,
        stars: 0,
        forks: 0,
        releases: [],
        unavailable: true,
      }
    }

    const mainReleases: GitHubReleaseApiItem[] = mainReleasesRes.ok
      ? (await mainReleasesRes.json() as GitHubReleaseApiItem[])
      : []
    const updaterReleases: GitHubReleaseApiItem[] = updaterReleasesRes.ok
      ? (await updaterReleasesRes.json() as GitHubReleaseApiItem[])
      : []
    const repoMeta = repoRes.ok
      ? (await repoRes.json() as { stargazers_count?: number; forks_count?: number })
      : {}

    const byTag = new Map<string, ReleaseDownloadEntry>()
    const upsert = (tag: string, publishedAt: string, kind: 'direct' | 'updater', count: number) => {
      const current = byTag.get(tag) ?? {
        tag,
        directDownloads: 0,
        updaterDownloads: 0,
        totalDownloads: 0,
        publishedAt,
      }
      if (kind === 'direct') current.directDownloads += count
      else current.updaterDownloads += count
      current.totalDownloads = current.directDownloads + current.updaterDownloads
      if (publishedAt && (!current.publishedAt || publishedAt > current.publishedAt)) {
        current.publishedAt = publishedAt
      }
      byTag.set(tag, current)
    }

    for (const rel of mainReleases) {
      if (rel.draft || !rel.tag_name) continue
      upsert(rel.tag_name, rel.published_at ?? '', 'direct', sumInstallerDownloads(rel.assets))
    }
    for (const rel of updaterReleases) {
      if (rel.draft || !rel.tag_name) continue
      upsert(rel.tag_name, rel.published_at ?? '', 'updater', sumInstallerDownloads(rel.assets))
    }

    const releases = [...byTag.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    const directInstallerDownloads = releases.reduce((s, r) => s + r.directDownloads, 0)
    const updaterInstallerDownloads = releases.reduce((s, r) => s + r.updaterDownloads, 0)

    return {
      totalInstallerDownloads: directInstallerDownloads + updaterInstallerDownloads,
      directInstallerDownloads,
      updaterInstallerDownloads,
      stars: typeof repoMeta.stargazers_count === 'number' ? repoMeta.stargazers_count : 0,
      forks: typeof repoMeta.forks_count === 'number' ? repoMeta.forks_count : 0,
      releases: releases.slice(0, 10),
      unavailable: false,
    }
  } catch {
    return {
      totalInstallerDownloads: 0,
      directInstallerDownloads: 0,
      updaterInstallerDownloads: 0,
      stars: 0,
      forks: 0,
      releases: [],
      unavailable: true,
    }
  }
}
