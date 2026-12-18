import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  InstalledLicenseClaims,
  InstalledLicenseStatus,
} from './desktop'
import {
  CommercialAccessService,
  createCommercialAccessController,
  type CommercialClient,
  type CommercialDesktopBridge,
} from './commercialAccess'
import type { RemoteEntitlement } from './accessStatus'

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-09-21T12:00:00.000Z')) })
afterEach(() => vi.useRealTimers())

const deviceHash = 'a'.repeat(64)

function claims(
  source: InstalledLicenseClaims['source'] = 'trial',
  state: InstalledLicenseClaims['state'] = 'trialing',
): InstalledLicenseClaims {
  return {
    version: 1,
    keyId: 'key-1',
    licenseId: 'license-1',
    userId: 'user-1',
    deviceId: 'device-1',
    product: 'resumoselect-pro',
    source,
    state,
    features: ['pro'],
    issuedAt: 1_800_000_000,
    notBefore: 1_800_000_000,
    expiresAt: 1_800_604_800,
    serverTime: 1_800_000_000,
  }
}

function client(session = true, entitlement: RemoteEntitlement | null = null) {
  const invoke = vi.fn<CommercialClient['functions']['invoke']>(async (name) => {
    if (name === 'start-trial') return { data: { state: 'trialing' }, error: null }
    if (name === 'activate-device') return { data: { state: 'trialing' }, error: null }
    return { data: { payload: 'payload', signature: 'signature' }, error: null }
  })
  const implementation: CommercialClient = {
    auth: {
      getSession: vi.fn(async () => ({
        data: {
          session: session
            ? { access_token: 'token', user: { id: 'user-1', email: 'user@example.com' } }
            : null,
        },
        error: null,
      })),
      signUp: vi.fn(async () => ({
        data: {
          user: { id: 'user-1', email: 'user@example.com' },
          session: session
            ? { access_token: 'token', user: { id: 'user-1', email: 'user@example.com' } }
            : null,
        },
        error: null,
      })),
      signInWithPassword: vi.fn(async () => ({
        data: {
          user: { id: 'user-1', email: 'user@example.com' },
          session: { access_token: 'token', user: { id: 'user-1', email: 'user@example.com' } },
        },
        error: null,
      })),
      verifyOtp: vi.fn(async () => ({
        data: {
          user: { id: 'user-1', email: 'user@example.com' },
          session: { access_token: 'token', user: { id: 'user-1', email: 'user@example.com' } },
        },
        error: null,
      })),
      resend: vi.fn(async () => ({ data: {}, error: null })),
      resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
      updateUser: vi.fn(async () => ({
        data: { user: { id: 'user-1', email: 'user@example.com' } },
        error: null,
      })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    functions: { invoke },
    schema: vi.fn(() => ({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: entitlement, error: null })),
        })),
      })),
    })),
  }
  return { implementation, invoke }
}

function bridge(status: InstalledLicenseStatus = { status: 'missing' }) {
  const implementation: CommercialDesktopBridge = {
    getInstallationIdentity: vi.fn(async () => ({ deviceHash })),
    getLicenseStatus: vi.fn(async () => status),
    installSignedLicense: vi.fn(async (): Promise<InstalledLicenseStatus> => ({
      status: 'valid',
      claims: claims(),
    })),
    clearLicense: vi.fn(async () => undefined),
  }
  return implementation
}

describe('commercial access service', () => {
  it('grants local features without contacting Supabase in explicit development mode', async () => {
    const service = createCommercialAccessController(true)

    const access = await service.initialize()

    expect(access).toMatchObject({
      state: 'launch_free',
      offline: true,
      errorCode: 'supabase_disabled_for_local_development',
    })
    expect(access.capabilities.edit).toBe(true)
    expect(access.capabilities.capture).toBe(true)
  })

  it('provisions trial, device and signed license with one correlation UUID', async () => {
    const remote = client()
    const native = bridge()
    const service = new CommercialAccessService(remote.implementation, native)

    const access = await service.initialize()

    expect(access.state).toBe('trialing')
    expect(access.capabilities.edit).toBe(true)
    expect(remote.invoke).toHaveBeenCalledTimes(3)
    const bodies = remote.invoke.mock.calls.map((call) => call[1].body)
    expect(bodies.map((body) => body.requestId)).toEqual([
      bodies[0].requestId,
      bodies[0].requestId,
      bodies[0].requestId,
    ])
    expect(bodies[1]).toMatchObject({ deviceHash, displayName: 'ResumoSelect no Windows' })
    expect(bodies[2]).toMatchObject({ deviceHash })
    expect(native.installSignedLicense).toHaveBeenCalledWith(JSON.stringify({
      payload: 'payload',
      signature: 'signature',
    }))
  })

  it('uses the remote entitlement on startup when the local license is still valid', async () => {
    const remote = client(true, {
      state: 'active',
      valid_until: '2026-09-29T12:00:00.000Z',
      grace_until: null,
    })
    const native = bridge({ status: 'valid', claims: claims('subscription', 'active') })

    const access = await new CommercialAccessService(remote.implementation, native).initialize()

    expect(access.state).toBe('active')
    expect(remote.invoke).not.toHaveBeenCalled()
    expect(native.installSignedLicense).not.toHaveBeenCalled()
  })

  it('uses a valid signed cached license when offline', async () => {
    const remote = client()
    remote.implementation.auth.getSession = vi.fn(async () => ({
      data: { session: null },
      error: { message: 'offline', code: 'network_error' },
    }))
    const native = bridge({ status: 'valid', claims: claims('subscription', 'grace_period') })

    const access = await new CommercialAccessService(remote.implementation, native).initialize()

    expect(access.state).toBe('grace')
    expect(access.offline).toBe(true)
    expect(access.capabilities.export).toBe(true)
    expect(access.capabilities.edit).toBe(true)
  })

  it.each([
    ['founder', 'founder'],
    ['launch', 'launch_free'],
  ] as const)('maps a signed %s license to %s access', async (source, expectedState) => {
    const remote = client()
    remote.implementation.auth.getSession = vi.fn(async () => ({
      data: { session: null },
      error: { message: 'offline', code: 'network_error' },
    }))
    const native = bridge({ status: 'valid', claims: claims(source, expectedState) })

    const access = await new CommercialAccessService(remote.implementation, native).initialize()

    expect(access.state).toBe(expectedState)
    expect(access.capabilities.edit).toBe(true)
    expect(access.offline).toBe(true)
  })

  it('keeps an unauthenticated installation read-only without local trial decisions', async () => {
    const remote = client(false)
    const access = await new CommercialAccessService(remote.implementation, bridge()).initialize()

    expect(access.state).toBe('offline_unverified')
    expect(access.capabilities.read).toBe(true)
    expect(access.capabilities.export).toBe(true)
    expect(access.capabilities.edit).toBe(false)
    expect(remote.invoke).not.toHaveBeenCalled()
  })

  it('refreshes an existing entitlement through a read-only path', async () => {
    const remote = client(true, {
      state: 'active',
      valid_until: '2026-09-29T12:00:00.000Z',
      grace_until: null,
    })
    const access = await new CommercialAccessService(remote.implementation, bridge()).refresh()

    expect(access).toMatchObject({
      state: 'active',
      userId: 'user-1',
      expiresAt: '2026-09-29T12:00:00.000Z',
      offline: false,
    })
    expect(remote.invoke).not.toHaveBeenCalled()
  })

  it('reports email confirmation without starting a trial prematurely', async () => {
    const remote = client(false)
    const result = await new CommercialAccessService(remote.implementation, bridge())
      .signUp('  Maria   da Silva  ', ' USER@Example.COM ', 'safe-password')

    expect(result.needsEmailConfirmation).toBe(true)
    expect(result.confirmationEmail).toBe('user@example.com')
    expect(result.access.errorCode).toBe('email_confirmation_required')
    expect(remote.implementation.auth.signUp).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'safe-password',
      options: {
        data: { full_name: 'Maria da Silva' },
      },
    })
    expect(remote.invoke).not.toHaveBeenCalled()
  })

  it('rejects an invalid full name before contacting Supabase', async () => {
    const remote = client(false)

    await expect(new CommercialAccessService(remote.implementation, bridge())
      .signUp(' ', 'user@example.com', 'safe-password'))
      .rejects.toMatchObject({ code: 'invalid_full_name' })

    expect(remote.implementation.auth.signUp).not.toHaveBeenCalled()
  })

  it('verifies the six-digit email code and provisions access', async () => {
    const remote = client()
    const service = new CommercialAccessService(remote.implementation, bridge())

    const result = await service.verifyEmail(' USER@Example.COM ', '123 456')

    expect(remote.implementation.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'user@example.com',
      token: '123456',
      type: 'signup',
    })
    expect(result.access.state).toBe('trialing')
    expect(result.confirmationEmail).toBeNull()
  })

  it('resends signup confirmation without exposing provider credentials', async () => {
    const remote = client(false)
    const service = new CommercialAccessService(remote.implementation, bridge())

    await service.resendConfirmation(' USER@Example.COM ')

    expect(remote.implementation.auth.resend).toHaveBeenCalledWith({
      email: 'user@example.com',
      type: 'signup',
    })
  })

  it('requests password recovery through the stable callback URL', async () => {
    const remote = client(false)
    const recovery = client(false)
    const service = new CommercialAccessService(
      remote.implementation,
      bridge(),
      'ResumoSelect no Windows',
      recovery.implementation,
    )

    await service.requestPasswordReset(
      ' USER@Example.COM ',
      'https://app.resumoselect.com/auth/callback?flow=recovery',
    )

    expect(recovery.implementation.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'user@example.com',
      { redirectTo: 'https://app.resumoselect.com/auth/callback?flow=recovery' },
    )
    expect(remote.implementation.auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('validates and updates a new password through Supabase Auth', async () => {
    const remote = client(false)
    const service = new CommercialAccessService(remote.implementation, bridge())

    await expect(service.updatePassword('short', 'short')).rejects.toMatchObject({
      code: 'invalid_password',
    })
    await expect(service.updatePassword('safe-password', 'different-password')).rejects.toMatchObject({
      code: 'password_mismatch',
    })

    await service.updatePassword('safe-password', 'safe-password')

    expect(remote.implementation.auth.updateUser).toHaveBeenCalledWith({ password: 'safe-password' })
  })

  it('does not expose an unknown provider error during password recovery', async () => {
    const remote = client(false)
    remote.implementation.auth.resetPasswordForEmail = vi.fn(async () => ({
      data: {},
      error: { code: 'provider_internal_error', message: 'internal provider details' },
    }))
    remote.implementation.auth.updateUser = vi.fn(async () => ({
      data: { user: null },
      error: { code: 'provider_internal_error', message: 'internal provider details' },
    }))
    const service = new CommercialAccessService(remote.implementation, bridge())

    await expect(service.requestPasswordReset(
      'user@example.com',
      'https://app.resumoselect.com/auth/callback?flow=recovery',
    )).rejects.toMatchObject({
      code: 'provider_internal_error',
      message: 'Não foi possível enviar as instruções de recuperação agora.',
    })
    await expect(service.updatePassword('safe-password', 'safe-password')).rejects.toMatchObject({
      code: 'provider_internal_error',
      message: 'Não foi possível atualizar sua senha agora.',
    })
  })

  it('opens the confirmation-code step when an existing account is not confirmed', async () => {
    const remote = client(false)
    remote.implementation.auth.signInWithPassword = vi.fn(async () => ({
      data: { user: null, session: null },
      error: { message: 'Email not confirmed' },
    }))
    const service = new CommercialAccessService(remote.implementation, bridge())

    const result = await service.signIn(' USER@Example.COM ', 'safe-password')

    expect(remote.implementation.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'user@example.com',
      password: 'safe-password',
    })
    expect(result).toMatchObject({
      needsEmailConfirmation: true,
      confirmationEmail: 'user@example.com',
      access: {
        state: 'offline_unverified',
        errorCode: 'email_confirmation_required',
      },
    })
    expect(remote.invoke).not.toHaveBeenCalled()
  })

  it('shows a useful message when an email code has expired', async () => {
    const remote = client()
    remote.implementation.auth.verifyOtp = vi.fn(async () => ({
      data: { user: null, session: null },
      error: { code: 'otp_expired', message: 'Email link is invalid or has expired' },
    }))

    await expect(new CommercialAccessService(remote.implementation, bridge())
      .verifyEmail('user@example.com', '123456'))
      .rejects.toMatchObject({
        code: 'otp_expired',
        message: 'Este código expirou ou já foi utilizado. Solicite um novo código.',
      })
  })

  it('translates common sign-in failures into actionable messages', async () => {
    const remote = client(false)
    remote.implementation.auth.signInWithPassword = vi.fn(async () => ({
      data: { user: null, session: null },
      error: { code: 'invalid_login_credentials', message: 'Invalid login credentials' },
    }))

    await expect(new CommercialAccessService(remote.implementation, bridge())
      .signIn('user@example.com', 'wrong-password'))
      .rejects.toMatchObject({
        code: 'invalid_login_credentials',
        message: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
      })
  })

  it('explains when signup is attempted with an existing email', async () => {
    const remote = client(false)
    remote.implementation.auth.signUp = vi.fn(async () => ({
      data: { user: null, session: null },
      error: { code: 'user_already_exists', message: 'User already registered' },
    }))

    await expect(new CommercialAccessService(remote.implementation, bridge())
      .signUp('Maria da Silva', 'user@example.com', 'safe-password'))
      .rejects.toMatchObject({
        code: 'user_already_exists',
        message: 'Este e-mail já possui uma conta. Use a opção Entrar.',
      })
  })

  it('clears only this installation license during local sign-out', async () => {
    const remote = client()
    const native = bridge({ status: 'valid', claims: claims() })

    const access = await new CommercialAccessService(remote.implementation, native).signOut()

    expect(remote.implementation.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(native.clearLicense).toHaveBeenCalledOnce()
    expect(access.state).toBe('offline_unverified')
  })
})
