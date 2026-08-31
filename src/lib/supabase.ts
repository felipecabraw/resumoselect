import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js'

import { createSecureSupabaseStorage } from './secureSupabaseStorage'
import { isTauri } from './desktop'

export const SUPABASE_URL = 'https://oembaepwgmpvonoxstdl.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || 'sb_publishable_yGmoGsd2aTQOosZBQc-WeA_VKlqa66R'

let singleton: SupabaseClient | null = null
let recoverySingleton: SupabaseClient | null = null

export function authStorageForRuntime(
  desktop: boolean,
  nativeStorage: SupportedStorage,
  browserStorage: SupportedStorage,
): SupportedStorage {
  return desktop ? nativeStorage : browserStorage
}

export function getSupabaseClient(): SupabaseClient {
  singleton ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: authStorageForRuntime(
        isTauri(),
        createSecureSupabaseStorage(),
        window.localStorage,
      ),
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  })
  return singleton
}

export function getSupabaseRecoveryClient(): SupabaseClient {
  recoverySingleton ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: true,
    },
  })
  return recoverySingleton
}
