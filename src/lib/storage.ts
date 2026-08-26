import type { AppPreferences, ShortcutAlternatives, SummaryDocument } from '../types'

const key = 'resumoselect.documents'
const preferencesKey = 'resumoselect.preferences'
const pendingCheckoutKey = 'resumoselect.pending-checkout'

const checkoutOrderIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u

export function loadLocalDocuments() {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as SummaryDocument[]) : []
  } catch {
    return []
  }
}

export function saveLocalDocuments(documents: SummaryDocument[]) {
  try {
    localStorage.setItem(key, JSON.stringify(documents))
    return true
  } catch {
    return false
  }
}

export function loadLocalPreferences(defaults: AppPreferences) {
  try {
    const raw = localStorage.getItem(preferencesKey)
    if (!raw) return defaults

    const parsed = JSON.parse(raw) as Partial<AppPreferences>
    const parsedShortcuts = (parsed.shortcuts ?? {}) as Partial<AppPreferences['shortcuts']>
    const parsedAlternatives = (parsedShortcuts.alternatives ?? {}) as Partial<ShortcutAlternatives>

    return {
      ...defaults,
      ...parsed,
      shortcuts: {
        ...defaults.shortcuts,
        ...parsedShortcuts,
        alternatives: {
          ...defaults.shortcuts.alternatives,
          ...parsedAlternatives,
        },
      },
    } as AppPreferences
  } catch {
    return defaults
  }
}

export function saveLocalPreferences(preferences: AppPreferences) {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify(preferences))
    return true
  } catch {
    return false
  }
}

export function loadPendingCheckoutId(): string | null {
  try {
    const value = localStorage.getItem(pendingCheckoutKey)?.trim().toLowerCase() ?? ''
    return checkoutOrderIdPattern.test(value) ? value : null
  } catch {
    return null
  }
}

export function savePendingCheckoutId(orderId: string): boolean {
  const normalized = orderId.trim().toLowerCase()
  if (!checkoutOrderIdPattern.test(normalized)) return false
  try {
    localStorage.setItem(pendingCheckoutKey, normalized)
    return true
  } catch {
    return false
  }
}

export function clearPendingCheckoutId(): boolean {
  try {
    localStorage.removeItem(pendingCheckoutKey)
    return true
  } catch {
    return false
  }
}
