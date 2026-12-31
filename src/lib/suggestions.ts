import { getSupabaseClient } from './supabase'

export type SuggestionCategory = 'recurso' | 'editor' | 'freemium' | 'bug'

export const SUGGESTION_CATEGORY_LABELS: Record<SuggestionCategory, string> = {
  recurso: 'Novo recurso para estudos',
  editor: 'Melhoria no editor de resumos',
  freemium: 'Freemium Pro',
  bug: 'Relatar um erro',
}

export type StudentSuggestionItem = {
  id: string
  userId: string
  userEmail: string
  planLabel: string
  category: SuggestionCategory
  message: string
  status: 'received' | 'reviewing' | 'planned' | 'shipped'
  createdAt: string
}

function normalizeCategory(raw: unknown): SuggestionCategory {
  if (raw === 'editor' || raw === 'freemium' || raw === 'bug') return raw
  return 'recurso'
}

function normalizeStatus(raw: unknown): StudentSuggestionItem['status'] {
  if (raw === 'reviewing' || raw === 'planned' || raw === 'shipped') return raw
  return 'received'
}

function normalizeSuggestion(raw: Record<string, unknown>): StudentSuggestionItem {
  return {
    id: String(raw.id ?? ''),
    userId: String(raw.user_id ?? ''),
    userEmail: String(raw.user_email ?? ''),
    planLabel: String(raw.plan_label ?? 'Gratuito (MIT)'),
    category: normalizeCategory(raw.category),
    message: String(raw.message ?? ''),
    status: normalizeStatus(raw.status),
    createdAt: String(raw.created_at ?? ''),
  }
}

export async function submitStudentSuggestion(input: {
  category: SuggestionCategory
  message: string
  planLabel?: string
}): Promise<StudentSuggestionItem> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Serviço indisponível no momento.')
  const cleanMessage = input.message.trim()
  if (cleanMessage.length < 8) {
    throw new Error('Escreva sua sugestão com pelo menos 8 caracteres.')
  }
  if (cleanMessage.length > 1500) {
    throw new Error('A sugestão deve ter no máximo 1.500 caracteres.')
  }

  const { data, error } = await supabase.schema('telemetry').rpc('submit_student_suggestion', {
    p_category: input.category,
    p_message: cleanMessage,
    p_plan_label: input.planLabel?.trim() || 'Gratuito (MIT)',
  })

  if (error || !data || typeof data !== 'object') {
    throw new Error(error?.message || 'Não foi possível enviar sua sugestão agora.')
  }
  return normalizeSuggestion(data as Record<string, unknown>)
}

export async function fetchAdminSuggestions(limit = 100): Promise<StudentSuggestionItem[]> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase não configurado neste ambiente.')

  const { data, error } = await supabase.schema('telemetry').rpc('admin_list_student_suggestions', {
    p_limit: limit,
  })
  if (error) {
    throw new Error(error.message || 'Não foi possível carregar as sugestões.')
  }
  return Array.isArray(data)
    ? data.map((item) => normalizeSuggestion(item as Record<string, unknown>))
    : []
}
