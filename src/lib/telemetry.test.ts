// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'

const rpcMock = vi.fn().mockResolvedValue({ data: null, error: null })
const schemaMock = vi.fn(() => ({ rpc: rpcMock }))
const isTauriMock = vi.fn(() => false)

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => isTauriMock(),
}))

vi.mock('./supabase', () => ({
  getSupabaseClient: () => ({ schema: schemaMock }),
}))

import {
  getOrCreateInstallId,
  isTelemetryOptedOut,
  sendDesktopHeartbeat,
  setTelemetryOptOut,
  TELEMETRY_INSTALL_ID_KEY,
  TELEMETRY_OPT_OUT_KEY,
  TELEMETRY_WEB_VISIT_KEY,
  trackDesktopEvent,
  trackWebEvent,
} from './telemetry'

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  rpcMock.mockClear()
  schemaMock.mockClear()
  isTauriMock.mockReturnValue(false)
})

describe('telemetry client', () => {
  it('persists a valid anonymous UUID install_id across calls', () => {
    const first = getOrCreateInstallId()
    const second = getOrCreateInstallId()
    expect(first).toBeTruthy()
    expect(first).toBe(second)
    expect(localStorage.getItem(TELEMETRY_INSTALL_ID_KEY)).toBe(first)
  })

  it('respects user opt-out for desktop heartbeats and events', async () => {
    isTauriMock.mockReturnValue(true)
    setTelemetryOptOut(true)
    expect(isTelemetryOptedOut()).toBe(true)
    expect(localStorage.getItem(TELEMETRY_OPT_OUT_KEY)).toBe('1')

    await sendDesktopHeartbeat({ isCloudLinked: false, sessionDeltaSeconds: 120 })
    await trackDesktopEvent('pix_button_click', { origin: 'sidebar' })
    expect(rpcMock).not.toHaveBeenCalled()

    setTelemetryOptOut(false)
    await sendDesktopHeartbeat({ isCloudLinked: true, sessionDeltaSeconds: 120 })
    await trackDesktopEvent('pix_button_click', { origin: 'sidebar' })
    expect(schemaMock).toHaveBeenCalledWith('telemetry')
    expect(rpcMock).toHaveBeenCalledWith('record_heartbeat', expect.objectContaining({
      p_platform: 'windows',
      p_is_cloud_linked: true,
      p_session_delta_seconds: 120,
    }))
    expect(rpcMock).toHaveBeenCalledWith('record_event', expect.objectContaining({
      p_event_name: 'pix_button_click',
      p_source: 'desktop',
      p_metadata: { origin: 'sidebar' },
    }))
  })

  it('deduplicates web_page_view per browser session and tracks download clicks', async () => {
    isTauriMock.mockReturnValue(false)
    await trackWebEvent('web_page_view', { path: '/' })
    await trackWebEvent('web_page_view', { path: '/' })
    await trackWebEvent('web_download_click', { placement: 'hero' })

    expect(sessionStorage.getItem(TELEMETRY_WEB_VISIT_KEY)).toBe('1')
    expect(rpcMock).toHaveBeenCalledTimes(2)
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'record_event', expect.objectContaining({
      p_event_name: 'web_page_view',
      p_source: 'web',
    }))
    expect(rpcMock).toHaveBeenNthCalledWith(2, 'record_event', expect.objectContaining({
      p_event_name: 'web_download_click',
      p_source: 'web',
      p_metadata: { placement: 'hero' },
    }))
  })
})
