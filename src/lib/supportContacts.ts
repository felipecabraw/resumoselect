export const SUPPORT_EMAIL = 'felipecabraw@gmail.com'

export const SUPPORT_MAILTO_URL = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Suporte ResumoSelect')}`

export const SUPPORT_TICKET_URL = 'https://github.com/felipecabraw/resumoselect/issues/new/choose'

export const SUPPORT_BUG_PROMPT = 'Encontrou bugs? Entre em contato com o suporte e abra um ticket.'

export type ContactChannel = {
  id: 'instagram-creator' | 'x-creator' | 'instagram-project' | 'email-support'
  network: string
  role: string
  handle: string
  href: string
  external: boolean
}

export const CREATOR_CONTACTS: readonly ContactChannel[] = [
  {
    id: 'instagram-creator',
    network: 'Instagram',
    role: 'Criador',
    handle: '@felipecabraw',
    href: 'https://www.instagram.com/felipecabraw/',
    external: true,
  },
  {
    id: 'x-creator',
    network: 'X',
    role: 'Criador',
    handle: '@felipecabraw',
    href: 'https://x.com/felipecabraw',
    external: true,
  },
  {
    id: 'instagram-project',
    network: 'Instagram',
    role: 'Projeto',
    handle: '@servidor_ia_br',
    href: 'https://www.instagram.com/servidor_ia_br/',
    external: true,
  },
  {
    id: 'email-support',
    network: 'E-mail e suporte',
    role: 'ResumoSelect',
    handle: SUPPORT_EMAIL,
    href: SUPPORT_MAILTO_URL,
    external: false,
  },
] as const

export async function openExternalSupportUrl(url: string): Promise<void> {
  try {
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      const { openUrl } = await import('@tauri-apps/plugin-opener')
      await openUrl(url)
      return
    }
  } catch {
    // Fallback below if running outside Tauri or opener plugin is unavailable.
  }

  if (typeof window !== 'undefined') {
    if (url.startsWith('mailto:')) {
      window.location.href = url
    } else {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }
}
