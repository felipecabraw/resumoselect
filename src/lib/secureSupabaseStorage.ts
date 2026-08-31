import type { SupportedStorage } from '@supabase/supabase-js'

import {
  clearSecureAuthSession,
  loadSecureAuthSession,
  storeSecureAuthSession,
} from './desktop'

const STORAGE_VERSION = 1

type StoredEntries = {
  version: typeof STORAGE_VERSION
  entries: Record<string, string>
}

export type SecureAuthStorageBackend = {
  load: () => Promise<string | null>
  store: (serialized: string) => Promise<void>
  clear: () => Promise<void>
}

const desktopBackend: SecureAuthStorageBackend = {
  load: loadSecureAuthSession,
  store: storeSecureAuthSession,
  clear: clearSecureAuthSession,
}

function parseEntries(serialized: string | null): Record<string, string> {
  if (!serialized) return {}

  try {
    const value = JSON.parse(serialized) as Partial<StoredEntries>
    if (value.version !== STORAGE_VERSION || !value.entries || typeof value.entries !== 'object') return {}

    return Object.fromEntries(
      Object.entries(value.entries).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    )
  } catch {
    return {}
  }
}

/**
 * Supabase may use more than one storage key during authentication. The native
 * credential contains a small versioned map so none of those values ever need
 * localStorage. Browser-only development keeps the map in memory.
 */
export function createSecureSupabaseStorage(
  backend: SecureAuthStorageBackend = desktopBackend,
): SupportedStorage {
  let entries: Record<string, string> | null = null
  let mutationQueue = Promise.resolve()

  const hydrate = async () => {
    if (entries === null) entries = parseEntries(await backend.load())
    return entries
  }

  const enqueue = (mutation: (current: Record<string, string>) => Promise<void>) => {
    const queued = mutationQueue.then(async () => mutation(await hydrate()))
    mutationQueue = queued.catch(() => undefined)
    return queued
  }

  return {
    async getItem(key) {
      await mutationQueue
      return (await hydrate())[key] ?? null
    },
    async setItem(key, value) {
      await enqueue(async (current) => {
        current[key] = value
        await backend.store(JSON.stringify({ version: STORAGE_VERSION, entries: current }))
      })
    },
    async removeItem(key) {
      await enqueue(async (current) => {
        delete current[key]
        if (Object.keys(current).length === 0) {
          await backend.clear()
          return
        }
        await backend.store(JSON.stringify({ version: STORAGE_VERSION, entries: current }))
      })
    },
  }
}
