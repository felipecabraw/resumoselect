import { getSupabaseClient } from './supabase'

export type ProAccessReason = 'creator' | 'subscription' | 'courtesy' | 'free'

export type ProAccessStatus = {
  unlocked: boolean
  reason: ProAccessReason
  plan: string | null
  expiresAt: string | null
  checkedAt: string
}

export type AdminProCourtesy = {
  email: string
  notes: string | null
  expiresAt: string | null
  createdAt: string
  updatedAt: string
  revokedAt: string | null
  active: boolean
}

export type AdminProSubscriber = {
  userId: string
  email: string
  state: string
  source: string
  validUntil: string | null
  updatedAt: string
}

export type AdminProGrantsPayload = {
  courtesies: AdminProCourtesy[]
  subscribers: AdminProSubscriber[]
}

export const FREE_PRO_ACCESS: ProAccessStatus = {
  unlocked: false,
  reason: 'free',
  plan: null,
  expiresAt: null,
  checkedAt: '',
}

function normalizeCourtesy(raw: Record<string, unknown>): AdminProCourtesy {
  return {
    email: String(raw.email ?? ''),
    notes: typeof raw.notes === 'string' ? raw.notes : null,
    expiresAt: typeof raw.expires_at === 'string' ? raw.expires_at : null,
    createdAt: String(raw.created_at ?? ''),
    updatedAt: String(raw.updated_at ?? ''),
    revokedAt: typeof raw.revoked_at === 'string' ? raw.revoked_at : null,
    active: Boolean(raw.active),
  }
}

function normalizeSubscriber(raw: Record<string, unknown>): AdminProSubscriber {
  return {
    userId: String(raw.user_id ?? ''),
    email: String(raw.email ?? ''),
    state: String(raw.state ?? ''),
    source: String(raw.source ?? ''),
    validUntil: typeof raw.valid_until === 'string' ? raw.valid_until : null,
    updatedAt: String(raw.updated_at ?? ''),
  }
}

export async function fetchMyProAccess(): Promise<ProAccessStatus> {
  const supabase = getSupabaseClient()
  if (!supabase) {
    return { ...FREE_PRO_ACCESS, checkedAt: new Date().toISOString() }
  }
  const { data, error } = await supabase.schema('commercial').rpc('get_my_pro_access')
  if (error || !data || typeof data !== 'object') {
    throw new Error(error?.message ?? 'Não foi possível verificar o status do acesso Pro.')
  }
  const row = data as Record<string, unknown>
  const reasonRaw = String(row.reason ?? 'free')
  const reason: ProAccessReason =
    reasonRaw === 'creator' || reasonRaw === 'subscription' || reasonRaw === 'courtesy'
      ? reasonRaw
      : 'free'
  return {
    unlocked: Boolean(row.unlocked),
    reason,
    plan: typeof row.plan === 'string' ? row.plan : null,
    expiresAt: typeof row.expires_at === 'string' ? row.expires_at : null,
    checkedAt: new Date().toISOString(),
  }
}

export async function fetchAdminProGrants(): Promise<AdminProGrantsPayload> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase não configurado neste ambiente.')
  const { data, error } = await supabase.schema('telemetry').rpc('admin_list_pro_grants')
  if (error || !data || typeof data !== 'object') {
    throw new Error(error?.message ?? 'Não foi possível carregar cortesias e assinantes Pro.')
  }
  const payload = data as { courtesies?: unknown; subscribers?: unknown }
  return {
    courtesies: Array.isArray(payload.courtesies)
      ? payload.courtesies.map((item) => normalizeCourtesy(item as Record<string, unknown>))
      : [],
    subscribers: Array.isArray(payload.subscribers)
      ? payload.subscribers.map((item) => normalizeSubscriber(item as Record<string, unknown>))
      : [],
  }
}

export async function grantAdminProCourtesy(input: {
  email: string
  notes?: string | null
  expiresAt?: string | null
}): Promise<AdminProCourtesy> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase não configurado neste ambiente.')
  const { data, error } = await supabase.schema('telemetry').rpc('admin_grant_pro_courtesy', {
    p_email: input.email.trim().toLowerCase(),
    p_notes: input.notes?.trim() || null,
    p_expires_at: input.expiresAt || null,
  })
  if (error || !data || typeof data !== 'object') {
    throw new Error(error?.message ?? 'Não foi possível conceder a cortesia Pro.')
  }
  return normalizeCourtesy(data as Record<string, unknown>)
}

export async function revokeAdminProCourtesy(email: string): Promise<boolean> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase não configurado neste ambiente.')
  const { data, error } = await supabase.schema('telemetry').rpc('admin_revoke_pro_courtesy', {
    p_email: email.trim().toLowerCase(),
  })
  if (error) {
    throw new Error(error.message || 'Não foi possível revogar a cortesia Pro.')
  }
  return Boolean(data)
}
