import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { createSecureSupabaseStorage } from './secureSupabaseStorage'

export const SUPABASE_URL = 'https://dpqafpvhsdhxauybmmfg.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  || 'sb_publishable_nsS6XmQPua4mcqbm3fR68Q_RsTprpOl'

let singleton: SupabaseClient | null = null

export function getSupabaseClient(): SupabaseClient {
  singleton ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: createSecureSupabaseStorage(),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  })
  return singleton
}
