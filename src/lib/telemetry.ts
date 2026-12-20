import { isTauri } from '@tauri-apps/api/core'

import { getSupabaseClient } from './supabase'

export const TELEMETRY_INSTALL_ID_KEY = 'resumoselect-telemetry-install-id-v1'
export const TELEMETRY_OPT_OUT_KEY = 'resumoselect-telemetry-opt-out-v1'
export const TELEMETRY_WEB_VISIT_KEY = 'resumoselect-telemetry-web-visit-v1'
export const TELEMETRY_HEARTBEAT_INTERVAL_MS = 120_000

export type DesktopTelemetryEvent =
  | 'app_open'
  | 'pix_button_click'
  | 'pix_key_copy'
  | 'pix_brcode_copy'
  | 'capture_text'
  | 'capture_image'
  | 'capture_topic'
  | 'ocr_used'
  | 'export_docx'
  | 'export_pdf'
  | 'export_portable'
  | 'backup_restore'
  | 'cloud_login_success'
  | 'support_ticket_click'
  | 'support_email_click'
  | 'update_installed'

export type WebTelemetryEvent =
  | 'web_page_view'
  | 'web_download_click'
  | 'web_pix_key_copy'
  | 'web_pix_brcode_copy'
  | 'web_video_play'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

function generateAnonymousUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function isTelemetryOptedOut(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(TELEMETRY_OPT_OUT_KEY) === '1'
  } catch {
    return false
  }
}

export function setTelemetryOptOut(optedOut: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (optedOut) localStorage.setItem(TELEMETRY_OPT_OUT_KEY, '1')
    else localStorage.removeItem(TELEMETRY_OPT_OUT_KEY)
  } catch {
    // Ignore storage unavailability.
  }
}

export function getOrCreateInstallId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const existing = localStorage.getItem(TELEMETRY_INSTALL_ID_KEY)?.trim()
    if (existing && UUID_PATTERN.test(existing)) return existing
    const next = generateAnonymousUuid()
    localStorage.setItem(TELEMETRY_INSTALL_ID_KEY, next)
    return next
  } catch {
    return null
  }
}

function isDesktopRuntime(): boolean {
  try {
    return isTauri()
  } catch {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
  }
}

function safeAppVersion(): string {
  return typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim() ? __APP_VERSION__.trim() : '0.0.0'
}

export async function sendDesktopHeartbeat(options: {
  isCloudLinked: boolean
  sessionDeltaSeconds?: number
}): Promise<void> {
  if (!isDesktopRuntime() || isTelemetryOptedOut()) return
  const installId = getOrCreateInstallId()
  if (!installId) return

  try {
    const supabase = getSupabaseClient()
    await supabase.schema('telemetry').rpc('record_heartbeat', {
      p_install_id: installId,
      p_app_version: safeAppVersion(),
      p_platform: 'windows',
      p_is_cloud_linked: Boolean(options.isCloudLinked),
      p_session_delta_seconds: Math.max(0, Math.min(600, Math.round(options.sessionDeltaSeconds ?? 0))),
    })
  } catch {
    // Telemetry is strictly best-effort and must never interrupt study sessions.
  }
}

export async function trackDesktopEvent(
  eventName: DesktopTelemetryEvent,
  metadata: Record<string, string | number | boolean> = {},
): Promise<void> {
  if (!isDesktopRuntime() || isTelemetryOptedOut()) return
  const installId = getOrCreateInstallId()
  if (!installId) return

  try {
    const supabase = getSupabaseClient()
    await supabase.schema('telemetry').rpc('record_event', {
      p_event_name: eventName,
      p_source: 'desktop',
      p_install_id: installId,
      p_app_version: safeAppVersion(),
      p_metadata: metadata,
    })
  } catch {
    // Ignore offline or transient telemetry failures.
  }
}

export async function trackWebEvent(
  eventName: WebTelemetryEvent,
  metadata: Record<string, string | number | boolean> = {},
): Promise<void> {
  if (isDesktopRuntime()) return

  if (eventName === 'web_page_view') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (sessionStorage.getItem(TELEMETRY_WEB_VISIT_KEY) === '1') return
        sessionStorage.setItem(TELEMETRY_WEB_VISIT_KEY, '1')
      }
    } catch {
      // Proceed even if sessionStorage is unavailable.
    }
  }

  try {
    const supabase = getSupabaseClient()
    await supabase.schema('telemetry').rpc('record_event', {
      p_event_name: eventName,
      p_source: 'web',
      p_install_id: null,
      p_app_version: null,
      p_metadata: metadata,
    })
  } catch {
    // Ignore offline or transient telemetry failures.
  }
}
