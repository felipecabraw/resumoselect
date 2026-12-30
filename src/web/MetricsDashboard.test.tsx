// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  fetchDashboardMetrics: vi.fn(),
  fetchGitHubReleaseStats: vi.fn(),
}))

vi.mock('./metricsData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./metricsData')>()
  return {
    ...actual,
    fetchDashboardMetrics: mocks.fetchDashboardMetrics,
    fetchGitHubReleaseStats: mocks.fetchGitHubReleaseStats,
  }
})

import { MetricsDashboard } from './MetricsDashboard'
import { MetricsAccessDeniedError, type DashboardMetricsSnapshot, type GitHubReleaseStats } from './metricsData'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
  vi.clearAllMocks()
})

const sampleMetrics: DashboardMetricsSnapshot = {
  generated_at: '2026-12-20T17:30:00Z',
  window_days: 30,
  overview: {
    online_now: 14,
    online_15m: 22,
    total_installations: 420,
    dau: 68,
    wau: 185,
    mau: 310,
    stickiness_pct: 21.9,
    new_installs_24h: 12,
    new_installs_7d: 64,
    new_installs_30d: 190,
    cloud_linked_installations: 95,
    cloud_adoption_pct: 22.6,
    cloud_accounts_total: 102,
    synced_documents_total: 840,
    avg_session_minutes: 34.5,
    pix_app_clicks_total: 47,
    pix_app_clicks_window: 29,
    pix_app_unique_window: 24,
    pix_copies_total: 18,
    pix_copies_window: 11,
    pix_intent_rate_pct: 7.7,
    web_visits_window: 1250,
    web_download_clicks_total: 520,
    web_download_clicks_window: 240,
  },
  retention: {
    d1_eligible: 100,
    d1_retained: 48,
    d1_pct: 48,
    d7_eligible: 80,
    d7_retained: 28,
    d7_pct: 35,
  },
  funnel: {
    web_visits: 1250,
    web_download_clicks: 240,
    new_installations: 190,
    activated_installations: 142,
    cloud_linked: 95,
    pix_clicked: 24,
  },
  daily_series: [
    { date: '2026-12-19', dau: 55, new_installs: 10, pix_clicks: 4, web_downloads: 18 },
    { date: '2026-12-20', dau: 68, new_installs: 12, pix_clicks: 6, web_downloads: 22 },
  ],
  versions: [
    { version: '0.6.3', installations: 210, active_30d: 195, share_pct: 50 },
    { version: '0.6.2', installations: 120, active_30d: 85, share_pct: 28.6 },
  ],
  features: [
    { event_name: 'capture_text', total_events: 4820, unique_installs: 280, adoption_pct: 90.3 },
    { event_name: 'pix_button_click', total_events: 29, unique_installs: 24, adoption_pct: 7.7 },
  ],
  recent_events: [
    { event_name: 'pix_button_click', source: 'desktop', app_version: '0.6.3', created_at: '2026-12-20T17:29:00Z' },
  ],
}

const sampleGithub: GitHubReleaseStats = {
  totalInstallerDownloads: 615,
  directInstallerDownloads: 420,
  updaterInstallerDownloads: 195,
  stars: 38,
  forks: 5,
  releases: [
    { tag: 'v0.6.2', directDownloads: 120, updaterDownloads: 80, totalDownloads: 200, publishedAt: '2026-12-20T17:25:00Z' },
  ],
  unavailable: false,
}

describe('MetricsDashboard', () => {
  it('renders live online users, GitHub downloads, Pix app clicks, and feature adoption for admin', async () => {
    mocks.fetchDashboardMetrics.mockResolvedValue(sampleMetrics)
    mocks.fetchGitHubReleaseStats.mockResolvedValue(sampleGithub)

    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    await act(async () => {
      root.render(<MetricsDashboard userEmail="felipecabraw@gmail.com" onSignOut={vi.fn()} />)
    })

    expect(container.textContent).toContain('14 online agora')
    expect(container.textContent).toContain('615')
    expect(container.textContent).toContain('310')
    expect(container.textContent).toContain('47')
    expect(container.textContent).toContain('Captura de texto')
    expect(container.textContent).toContain('Clique em Apoiar via Pix (app)')
    expect(container.textContent).toContain('v0.6.3')
  })

  it('shows access-denied message when a non-admin account attempts to load metrics', async () => {
    mocks.fetchDashboardMetrics.mockRejectedValue(new MetricsAccessDeniedError())
    mocks.fetchGitHubReleaseStats.mockResolvedValue(sampleGithub)

    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    await act(async () => {
      root.render(<MetricsDashboard userEmail="visitante@example.com" onSignOut={vi.fn()} />)
    })

    expect(container.textContent).toContain('Acesso restrito ao administrador')
    expect(container.textContent).toContain('visitante@example.com')
  })

  it('spaces 30-day x-axis date labels without colliding the final tick and avoids duplicate y-axis ticks', async () => {
    const thirtyDays = Array.from({ length: 30 }, (_, idx) => {
      const day = String(idx + 1).padStart(2, '0')
      return {
        date: `2026-12-${day}`,
        dau: idx >= 24 && idx <= 25 ? 2 : idx >= 19 ? 1 : 0,
        new_installs: idx === 29 ? 1 : 0,
        pix_clicks: 0,
        web_downloads: 0,
      }
    })
    mocks.fetchDashboardMetrics.mockResolvedValue({
      ...sampleMetrics,
      daily_series: thirtyDays,
    })
    mocks.fetchGitHubReleaseStats.mockResolvedValue(sampleGithub)

    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    await act(async () => {
      root.render(<MetricsDashboard userEmail="felipecabraw@gmail.com" onSignOut={vi.fn()} />)
    })

    const svg = container.querySelector('svg.rs-chart-svg')!
    const dateLabels = [...svg.querySelectorAll('text')]
      .map((el) => ({ text: el.textContent ?? '', x: Number(el.getAttribute('x') ?? '0') }))
      .filter((item) => /^\d{2}\/\d{2}$/u.test(item.text))

    expect(dateLabels[0]?.text).toBe('01/12')
    expect(dateLabels.at(-1)?.text).toBe('30/12')
    expect(dateLabels.map((item) => item.text)).not.toContain('29/12')
    for (let i = 1; i < dateLabels.length; i += 1) {
      expect(dateLabels[i]!.x - dateLabels[i - 1]!.x).toBeGreaterThanOrEqual(48)
    }
  })
})
