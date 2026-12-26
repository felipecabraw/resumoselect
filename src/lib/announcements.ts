import { getSupabaseClient } from './supabase'

export type AnnouncementCategory = 'atualizacao' | 'aviso' | 'novidade' | 'manutencao'

export type AnnouncementItem = {
  id: string
  title: string
  body: string
  category: AnnouncementCategory
  version: string | null
  pinned: boolean
  published: boolean
  createdAt: string
  updatedAt: string
  source: 'release' | 'admin'
}

export type AdminAnnouncementInput = {
  title: string
  body: string
  category: AnnouncementCategory
  version?: string | null
  pinned?: boolean
  published?: boolean
}

type RawAnnouncementRow = {
  id: string
  title: string
  body: string
  category: string
  version?: string | null
  pinned?: boolean
  published?: boolean
  created_at: string
  updated_at?: string
}

const SEEN_STORAGE_KEY = 'resumoselect:announcements:seen:v1'

export const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  atualizacao: 'Atualização',
  aviso: 'Aviso',
  novidade: 'Novidade',
  manutencao: 'Manutenção',
}

/**
 * Automatic release announcements bundled with each version of ResumoSelect.
 * Always available offline in the desktop app and merged with live notices
 * published manually by the creator from the Admin Panel.
 */
export const BUILTIN_RELEASE_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: 'release-v0.6.4',
    title: 'Versão 0.6.4 — Sincronização blindada e Central de Avisos',
    body: [
      '• Corrigido definitivamente o problema em que capturas feitas enquanto a sincronização na nuvem estava em andamento podiam ser apagadas ao término do envio.',
      '• Adicionada proteção em três camadas: fila local com controle condicional (change_seq), bloqueio de auto-eco no pull e mesclagem segura que preserva todas as capturas em memória.',
      '• Novo ícone de Avisos no canto superior direito (ao lado do modo noturno) para acompanhar automaticamente tudo o que foi corrigido em cada atualização e comunicados oficiais.',
      '• Nova Área do Aluno integrada à landing page e Painel do Admin para gestão de métricas e avisos.',
    ].join('\n'),
    category: 'atualizacao',
    version: '0.6.4',
    pinned: false,
    published: true,
    createdAt: '2026-12-26T12:00:00.000Z',
    updatedAt: '2026-12-26T12:00:00.000Z',
    source: 'release',
  },
  {
    id: 'release-v0.6.3',
    title: 'Versão 0.6.3 — Métricas anônimas com controle de privacidade',
    body: [
      '• Telemetria anônima opcional (sem textos, imagens, e-mails ou IP) com opção de desativação em Preferências → Privacidade.',
      '• Painel interno de métricas em tempo real para acompanhamento da saúde e uso do aplicativo.',
    ].join('\n'),
    category: 'atualizacao',
    version: '0.6.3',
    pinned: false,
    published: true,
    createdAt: '2026-12-20T18:00:00.000Z',
    updatedAt: '2026-12-20T18:00:00.000Z',
    source: 'release',
  },
  {
    id: 'release-v0.6.2',
    title: 'Versão 0.6.2 — Canais oficiais de contato e suporte',
    body: [
      '• Acesso direto ao suporte e abertura de tickets de bugs no menu Ajuda, no painel lateral e na janela Sobre.',
      '• Seção oficial de contato do criador (@felipecabraw e @servidor_ia_br) na landing page.',
    ].join('\n'),
    category: 'atualizacao',
    version: '0.6.2',
    pinned: false,
    published: true,
    createdAt: '2026-12-20T14:00:00.000Z',
    updatedAt: '2026-12-20T14:00:00.000Z',
    source: 'release',
  },
  {
    id: 'release-v0.6.1',
    title: 'Versão 0.6.1 — Correção de imagens na nuvem, layout e backups',
    body: [
      '• Corrigido erro de permissão ao sincronizar resumos com imagens na nuvem.',
      '• Corrigida quebra de layout em resumos com títulos longos e visibilidade completa da barra lateral.',
      '• Restauração direta de backups .json, .resumoselect e .sqlite com atualização automática assinada.',
    ].join('\n'),
    category: 'atualizacao',
    version: '0.6.1',
    pinned: false,
    published: true,
    createdAt: '2026-12-20T11:00:00.000Z',
    updatedAt: '2026-12-20T11:00:00.000Z',
    source: 'release',
  },
]

function normalizeCategory(raw: string): AnnouncementCategory {
  if (raw === 'atualizacao' || raw === 'aviso' || raw === 'novidade' || raw === 'manutencao') {
    return raw
  }
  return 'aviso'
}

function mapRawRow(row: RawAnnouncementRow): AnnouncementItem {
  return {
    id: String(row.id),
    title: String(row.title ?? '').trim(),
    body: String(row.body ?? '').trim(),
    category: normalizeCategory(String(row.category ?? 'aviso')),
    version: row.version ? String(row.version).trim() : null,
    pinned: Boolean(row.pinned),
    published: row.published !== false,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at ?? row.created_at),
    source: 'admin',
  }
}

export function mergeAnnouncements(
  remoteAnnouncements: AnnouncementItem[],
  builtinAnnouncements: AnnouncementItem[] = BUILTIN_RELEASE_ANNOUNCEMENTS,
): AnnouncementItem[] {
  const seenIds = new Set<string>()
  const combined: AnnouncementItem[] = []

  for (const item of remoteAnnouncements) {
    if (!item.published || seenIds.has(item.id)) continue
    seenIds.add(item.id)
    combined.push(item)
  }

  for (const item of builtinAnnouncements) {
    if (seenIds.has(item.id)) continue
    seenIds.add(item.id)
    combined.push(item)
  }

  return combined.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    return Date.parse(b.createdAt) - Date.parse(a.createdAt)
  })
}

export function readSeenAnnouncementIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((item): item is string => typeof item === 'string'))
  } catch {
    return new Set()
  }
}

export function writeSeenAnnouncementIds(ids: Iterable<string>): void {
  try {
    const unique = [...new Set(ids)].slice(-200)
    window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(unique))
  } catch {
    // Ignore storage quota / private browsing issues
  }
}

export function countUnreadAnnouncements(
  items: AnnouncementItem[],
  seenIds: ReadonlySet<string>,
): number {
  let unread = 0
  for (const item of items) {
    if (!seenIds.has(item.id)) unread += 1
  }
  return unread
}

export async function fetchPublishedAnnouncements(limit = 30): Promise<AnnouncementItem[]> {
  try {
    const supabase = getSupabaseClient()
    const { data, error } = await supabase
      .schema('telemetry')
      .rpc('list_published_announcements', { p_limit: limit })
    if (error || !Array.isArray(data)) return []
    return (data as RawAnnouncementRow[]).map(mapRawRow)
  } catch {
    return []
  }
}

export async function checkIsCreatorAdmin(): Promise<boolean> {
  try {
    const supabase = getSupabaseClient()
    const { data, error } = await supabase.schema('telemetry').rpc('check_is_admin')
    if (error) return false
    return data === true
  } catch {
    return false
  }
}

export async function fetchAdminAnnouncements(limit = 100): Promise<AnnouncementItem[]> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .schema('telemetry')
    .rpc('admin_list_announcements', { p_limit: limit })
  if (error) {
    throw new Error(error.message || 'Não foi possível carregar os avisos.')
  }
  if (!Array.isArray(data)) return []
  return (data as RawAnnouncementRow[]).map(mapRawRow)
}

export async function createAdminAnnouncement(
  input: AdminAnnouncementInput,
): Promise<AnnouncementItem> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase.schema('telemetry').rpc('admin_create_announcement', {
    p_title: input.title.trim(),
    p_body: input.body.trim(),
    p_category: input.category,
    p_version: input.version?.trim() || null,
    p_pinned: Boolean(input.pinned),
    p_published: input.published !== false,
  })
  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível publicar o aviso.')
  }
  return mapRawRow(data as RawAnnouncementRow)
}

export async function updateAdminAnnouncement(
  id: string,
  input: AdminAnnouncementInput,
): Promise<AnnouncementItem> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase.schema('telemetry').rpc('admin_update_announcement', {
    p_id: id,
    p_title: input.title.trim(),
    p_body: input.body.trim(),
    p_category: input.category,
    p_version: input.version?.trim() || null,
    p_pinned: Boolean(input.pinned),
    p_published: input.published !== false,
  })
  if (error || !data) {
    throw new Error(error?.message || 'Não foi possível atualizar o aviso.')
  }
  return mapRawRow(data as RawAnnouncementRow)
}

export async function deleteAdminAnnouncement(id: string): Promise<boolean> {
  const supabase = getSupabaseClient()
  const { data, error } = await supabase
    .schema('telemetry')
    .rpc('admin_delete_announcement', { p_id: id })
  if (error) {
    throw new Error(error.message || 'Não foi possível excluir o aviso.')
  }
  return data === true
}
