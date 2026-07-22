import type { AppPreferences, SummaryDocument } from '../types'

const key = 'resumoselect.documents'
const preferencesKey = 'resumoselect.preferences'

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
    return {
      ...defaults,
      ...parsed,
      shortcuts: {
        ...defaults.shortcuts,
        ...parsed.shortcuts,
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
