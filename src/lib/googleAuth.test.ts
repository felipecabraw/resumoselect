import { describe, expect, it, vi } from 'vitest'

import {
  completeGoogleAuth,
  createGoogleAuthCallbackRunner,
  hasGoogleAuthCallbackCode,
  hasPasswordRecoveryCallback,
  googleAuthRedirectUrl,
  passwordRecoveryRedirectUrl,
  startGoogleAuth,
  type GoogleAuthClient,
} from './googleAuth'

function client(result: { data: unknown; error: { message: string; code?: string } | null }): GoogleAuthClient & { signInWithOAuth: ReturnType<typeof vi.fn> } {
  const signInWithOAuth = vi.fn().mockResolvedValue(result)
  const exchangeCodeForSession = vi.fn().mockResolvedValue({ data: { session: 'session' }, error: null })
  return {
    auth: { signInWithOAuth, exchangeCodeForSession },
    signInWithOAuth,
  } as unknown as GoogleAuthClient & { signInWithOAuth: ReturnType<typeof vi.fn> }
}

describe('Google authentication', () => {
  it('builds a callback URL for the active surface', () => {
    expect(googleAuthRedirectUrl('https://app.resumoselect.com')).toBe(
      'https://app.resumoselect.com/auth/callback',
    )
  })

  it('builds a recovery callback URL without reusing the Google flow', () => {
    expect(passwordRecoveryRedirectUrl('https://app.resumoselect.com')).toBe(
      'https://app.resumoselect.com/auth/callback?flow=recovery',
    )
    expect(hasPasswordRecoveryCallback(
      'https://app.resumoselect.com/auth/callback?flow=recovery&code=abc',
    )).toBe(true)
    expect(hasPasswordRecoveryCallback(
      'https://app.resumoselect.com/auth/callback?code=abc',
    )).toBe(false)
    expect(hasPasswordRecoveryCallback(
      'https://app.resumoselect.com/auth/callback?flow=recovery#access_token=access&refresh_token=refresh&type=recovery',
    )).toBe(true)
  })

  it('starts Google OAuth with PKCE and the selected callback', async () => {
    const mock = client({ data: { url: 'https://accounts.google.com/oauth' }, error: null })
    const redirect = vi.fn()

    await startGoogleAuth(mock, 'https://app.resumoselect.com', redirect)

    expect(mock.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: 'https://app.resumoselect.com/auth/callback',
        queryParams: { access_type: 'offline', prompt: 'select_account' },
      },
    })
    expect(redirect).toHaveBeenCalledWith('https://accounts.google.com/oauth')
  })

  it('exchanges the callback code and ignores ordinary page URLs', async () => {
    const mock = client({ data: { url: 'unused' }, error: null })

    await expect(completeGoogleAuth(mock, 'https://app.resumoselect.com/#/auth/callback?code=abc'))
      .resolves.toEqual({ session: 'session' })
    expect(mock.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc')

    const clean = client({ data: { url: 'unused' }, error: null })
    await expect(completeGoogleAuth(clean, 'https://app.resumoselect.com/#inicio')).resolves.toBeNull()
    expect(clean.auth.exchangeCodeForSession).not.toHaveBeenCalled()
  })

  it('exchanges a callback code only once when effects are replayed', async () => {
    const mock = client({ data: { url: 'unused' }, error: null })
    const runCallback = createGoogleAuthCallbackRunner(mock)
    const replayedRunCallback = createGoogleAuthCallbackRunner(mock)
    const callbackUrl = 'https://app.resumoselect.com/auth/callback?code=abc'

    await Promise.all([runCallback(callbackUrl), replayedRunCallback(callbackUrl)])

    expect(mock.auth.exchangeCodeForSession).toHaveBeenCalledOnce()
  })

  it('detects callback codes in path and hash-based redirects', () => {
    expect(hasGoogleAuthCallbackCode('https://app.resumoselect.com/auth/callback?code=abc')).toBe(true)
    expect(hasGoogleAuthCallbackCode('https://app.resumoselect.com/#/auth/callback?code=abc')).toBe(true)
    expect(hasGoogleAuthCallbackCode('https://app.resumoselect.com/#/inicio')).toBe(false)
  })
})
