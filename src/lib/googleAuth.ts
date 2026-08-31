import { getSupabaseClient } from './supabase'

type AuthError = { message: string; code?: string }

const callbackPromisesByClient = new WeakMap<object, Map<string, Promise<unknown | null>>>()

export type GoogleAuthClient = {
  auth: {
    signInWithOAuth: (options: {
      provider: 'google'
      options: {
        redirectTo: string
        queryParams: { access_type: 'offline'; prompt: 'select_account' }
      }
    }) => Promise<{ data: { url: string | null }; error: AuthError | null }>
    exchangeCodeForSession: (code: string) => Promise<{ data: unknown; error: AuthError | null }>
  }
}

export function googleAuthRedirectUrl(origin: string): string {
  return `${origin.replace(/\/$/u, '')}/auth/callback`
}

export function passwordRecoveryRedirectUrl(origin: string): string {
  return `${googleAuthRedirectUrl(origin)}?flow=recovery`
}

function hashParameters(hash: string): URLSearchParams {
  const queryStart = hash.indexOf('?')
  const serialized = queryStart >= 0
    ? hash.slice(queryStart + 1)
    : hash.startsWith('#')
      ? hash.slice(1)
      : ''
  return new URLSearchParams(serialized)
}

function callbackParameters(href: string): URLSearchParams {
  const url = new URL(href)
  const parameters = new URLSearchParams(url.search)
  for (const [key, value] of hashParameters(url.hash)) {
    if (!parameters.has(key)) parameters.set(key, value)
  }
  return parameters
}

function callbackCode(href: string): string | null {
  return callbackParameters(href).get('code')
}

export function hasGoogleAuthCallbackCode(href = window.location.href): boolean {
  return Boolean(callbackCode(href))
}

export function hasPasswordRecoveryCallback(href = window.location.href): boolean {
  const parameters = callbackParameters(href)
  const recoveryType = parameters.get('flow') ?? parameters.get('type')
  return recoveryType === 'recovery'
    && Boolean(parameters.get('code') ?? parameters.get('access_token'))
}

export async function startGoogleAuth(
  client: GoogleAuthClient = getSupabaseClient() as unknown as GoogleAuthClient,
  origin = window.location.origin,
  redirect: (url: string) => void = (url) => window.location.assign(url),
): Promise<void> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: googleAuthRedirectUrl(origin),
      queryParams: { access_type: 'offline', prompt: 'select_account' },
    },
  })
  if (error) throw error
  if (!data.url) throw new Error('google_oauth_url_missing')
  redirect(data.url)
}

export async function completeGoogleAuth(
  client: GoogleAuthClient = getSupabaseClient() as unknown as GoogleAuthClient,
  href = window.location.href,
): Promise<unknown | null> {
  const code = callbackCode(href)
  if (!code) return null
  const { data, error } = await client.auth.exchangeCodeForSession(code)
  if (error) throw error
  return data
}

export function createGoogleAuthCallbackRunner(
  client: GoogleAuthClient = getSupabaseClient() as unknown as GoogleAuthClient,
): (href?: string) => Promise<unknown | null> {
  const clientKey = client as unknown as object
  let callbackPromises = callbackPromisesByClient.get(clientKey)
  if (!callbackPromises) {
    callbackPromises = new Map()
    callbackPromisesByClient.set(clientKey, callbackPromises)
  }

  return (href = window.location.href) => {
    const code = callbackCode(href)
    if (!code) return completeGoogleAuth(client, href)
    const callbackPromise = callbackPromises.get(code)
    if (callbackPromise) return callbackPromise
    const nextPromise = completeGoogleAuth(client, href)
    callbackPromises.set(code, nextPromise)
    return nextPromise
  }
}
