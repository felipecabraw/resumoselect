import { describe, expect, it, vi } from 'vitest'

import {
  completeGoogleAuth,
  googleAuthRedirectUrl,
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
      'https://app.resumoselect.com/#/auth/callback',
    )
  })

  it('starts Google OAuth with PKCE and the selected callback', async () => {
    const mock = client({ data: { url: 'https://accounts.google.com/oauth' }, error: null })
    const redirect = vi.fn()

    await startGoogleAuth(mock, 'https://app.resumoselect.com', redirect)

    expect(mock.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: 'https://app.resumoselect.com/#/auth/callback',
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
})
