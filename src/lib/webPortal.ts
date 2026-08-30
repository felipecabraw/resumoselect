export const DEFAULT_WEB_APP_URL = 'https://resumoselect.vercel.app'

export function resolveWebAppUrl(configured: string | undefined): string {
  return configured?.trim() || DEFAULT_WEB_APP_URL
}

function configuredPortalUrl(configured: string | undefined): URL | null {
  const candidate = configured?.trim()
  if (!candidate) return null
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return null
  }
  const localhost = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(localhost && url.protocol === 'http:')) return null
  return url
}

export function buildWebPortalUrl(
  configured: string | undefined,
  route = 'conta',
): string | null {
  const url = configuredPortalUrl(configured)
  if (!url) return null
  const normalizedRoute = route.replace(/^\/+|\/+$/gu, '')
  if (!/^[A-Za-z0-9?=&_-]+(?:\/[A-Za-z0-9?=&_-]+)*$/u.test(normalizedRoute)) return null
  url.hash = `/${normalizedRoute}`
  return url.toString()
}

export function buildWebAuthCallbackUrl(configured: string | undefined): string | null {
  const url = configuredPortalUrl(configured)
  if (!url) return null
  url.pathname = '/auth/callback'
  url.search = '?flow=recovery'
  url.hash = ''
  return url.toString()
}
