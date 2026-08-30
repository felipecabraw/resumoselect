import { v7 as uuid } from 'uuid'

import {
  clearInstalledLicense,
  getInstallationIdentity,
  getInstalledLicenseStatus,
  installSignedLicense,
  type InstalledLicenseClaims,
  type InstalledLicenseStatus,
} from './desktop'
import {
  capabilitiesFor,
  type CapabilitySet,
  type EntitlementState,
} from './entitlement'
import { getSupabaseClient, getSupabaseRecoveryClient } from './supabase'
import { validatePasswordChange } from './authRecovery'
import { parseEntitlementStatus, type RemoteEntitlement } from './accessStatus'

type ServiceError = {
  message: string
  code?: string
}

type AuthUser = {
  id: string
  email?: string
}

type AuthSession = {
  access_token: string
  user: AuthUser
}

export type CommercialClient = {
  auth: {
    getSession: () => Promise<{
      data: { session: AuthSession | null }
      error: ServiceError | null
    }>
    signUp: (credentials: {
      email: string
      password: string
      options: { data: { full_name: string } }
    }) => Promise<{
      data: { user: AuthUser | null; session: AuthSession | null }
      error: ServiceError | null
    }>
    signInWithPassword: (credentials: { email: string; password: string }) => Promise<{
      data: { user: AuthUser | null; session: AuthSession | null }
      error: ServiceError | null
    }>
    verifyOtp: (credentials: { email: string; token: string; type: 'signup' }) => Promise<{
      data: { user: AuthUser | null; session: AuthSession | null }
      error: ServiceError | null
    }>
    resend: (credentials: { email: string; type: 'signup' }) => Promise<{
      data: unknown
      error: ServiceError | null
    }>
    resetPasswordForEmail: (email: string, options: { redirectTo: string }) => Promise<{
      data: unknown
      error: ServiceError | null
    }>
    updateUser: (attributes: { password: string }) => Promise<{
      data: { user: AuthUser | null }
      error: ServiceError | null
    }>
    signOut: (options: { scope: 'local' }) => Promise<{ error: ServiceError | null }>
  }
  functions: {
    invoke: (
      name: 'start-trial' | 'activate-device' | 'issue-license',
      options: { body: Record<string, unknown> },
    ) => Promise<{ data: unknown; error: ServiceError | null }>
  }
  schema: (schema: 'commercial') => {
    from: (table: 'entitlements') => {
      select: (columns: 'state, valid_until, grace_until') => {
        maybeSingle: () => Promise<{ data: RemoteEntitlement | null; error: ServiceError | null }>
      }
    }
  }
}

export type CommercialDesktopBridge = {
  getInstallationIdentity: typeof getInstallationIdentity
  getLicenseStatus: typeof getInstalledLicenseStatus
  installSignedLicense: typeof installSignedLicense
  clearLicense: typeof clearInstalledLicense
}

const desktopBridge: CommercialDesktopBridge = {
  getInstallationIdentity,
  getLicenseStatus: getInstalledLicenseStatus,
  installSignedLicense,
  clearLicense: clearInstalledLicense,
}

export type CommercialAccessSnapshot = {
  state: EntitlementState
  capabilities: CapabilitySet
  userId: string | null
  expiresAt: string | null
  offline: boolean
  errorCode: string | null
}

export type CommercialAuthResult = {
  access: CommercialAccessSnapshot
  needsEmailConfirmation: boolean
  confirmationEmail: string | null
}

export type CommercialAccessController = {
  initialize: () => Promise<CommercialAccessSnapshot>
  refresh: () => Promise<CommercialAccessSnapshot>
  signUp: (fullName: string, email: string, password: string) => Promise<CommercialAuthResult>
  verifyEmail: (email: string, token: string) => Promise<CommercialAuthResult>
  resendConfirmation: (email: string) => Promise<void>
  requestPasswordReset: (email: string, origin: string) => Promise<void>
  updatePassword: (password: string, confirmation: string) => Promise<void>
  signIn: (email: string, password: string) => Promise<CommercialAuthResult>
  signOut: () => Promise<CommercialAccessSnapshot>
}

export class CommercialAccessError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'CommercialAccessError'
    this.code = code
  }
}

function snapshot(
  state: EntitlementState,
  values: Partial<Omit<CommercialAccessSnapshot, 'state' | 'capabilities'>> = {},
): CommercialAccessSnapshot {
  return {
    state,
    capabilities: capabilitiesFor(state),
    userId: values.userId ?? null,
    expiresAt: values.expiresAt ?? null,
    offline: values.offline ?? false,
    errorCode: values.errorCode ?? null,
  }
}

export const INITIAL_COMMERCIAL_ACCESS = snapshot('loading')

const LOCAL_OFFLINE_ERROR_CODE = 'supabase_disabled_for_local_development'

function localOfflineAccess(): CommercialAccessSnapshot {
  return snapshot('launch_free', {
    offline: true,
    errorCode: LOCAL_OFFLINE_ERROR_CODE,
  })
}

class LocalOfflineCommercialAccessService implements CommercialAccessController {
  async initialize(): Promise<CommercialAccessSnapshot> {
    return localOfflineAccess()
  }

  async refresh(): Promise<CommercialAccessSnapshot> {
    return localOfflineAccess()
  }

  async signUp(): Promise<CommercialAuthResult> {
    throw this.unavailable()
  }

  async verifyEmail(): Promise<CommercialAuthResult> {
    throw this.unavailable()
  }

  async resendConfirmation(): Promise<void> {
    throw this.unavailable()
  }

  async requestPasswordReset(): Promise<void> {
    throw this.unavailable()
  }

  async updatePassword(): Promise<void> {
    throw this.unavailable()
  }

  async signIn(): Promise<CommercialAuthResult> {
    throw this.unavailable()
  }

  async signOut(): Promise<CommercialAccessSnapshot> {
    return localOfflineAccess()
  }

  private unavailable(): CommercialAccessError {
    return new CommercialAccessError(
      LOCAL_OFFLINE_ERROR_CODE,
      'O Supabase est\u00e1 desativado temporariamente neste ambiente local.',
    )
  }
}

export function createCommercialAccessController(
  localOfflineMode = import.meta.env.DEV
    && import.meta.env.VITE_SUPABASE_DISABLED?.trim().toLowerCase() === 'true',
): CommercialAccessController {
  return localOfflineMode
    ? new LocalOfflineCommercialAccessService()
    : new CommercialAccessService(
      getSupabaseClient() as unknown as CommercialClient,
      desktopBridge,
      'ResumoSelect no Windows',
      getSupabaseRecoveryClient() as unknown as CommercialClient,
    )
}

function accessState(value: unknown): EntitlementState | null {
  switch (value) {
    case 'trialing':
      return 'trialing'
    case 'active':
      return 'active'
    case 'grace':
    case 'grace_period':
      return 'grace'
    case 'owner':
      return 'owner'
    case 'founder':
      return 'founder'
    case 'launch_free':
      return 'launch_free'
    case 'expired':
    case 'past_due':
    case 'canceled':
      return 'expired'
    default:
      return null
  }
}

function stateFromClaims(claims: InstalledLicenseClaims): EntitlementState {
  const signedState = accessState(claims.state)
  if (signedState) return signedState

  switch (claims.source) {
    case 'trial':
      return 'trialing'
    case 'subscription':
      return 'active'
    case 'founder':
      return 'founder'
    case 'launch':
      return 'launch_free'
    case 'owner':
    case 'support':
      return 'owner'
  }
}

function fromLicenseStatus(
  status: InstalledLicenseStatus,
  offline: boolean,
  errorCode: string | null = null,
): CommercialAccessSnapshot {
  if (status.status === 'valid' && status.claims) {
    return snapshot(stateFromClaims(status.claims), {
      userId: status.claims.userId,
      expiresAt: new Date(status.claims.expiresAt * 1_000).toISOString(),
      offline,
      errorCode,
    })
  }
  if (status.status === 'expired') return snapshot('expired', { offline, errorCode })
  return snapshot('offline_unverified', { offline, errorCode: errorCode ?? status.status })
}

function serviceError(
  error: ServiceError,
  fallbackCode: string,
  hideUnknownMessage = false,
): CommercialAccessError {
  const code = error.code ?? fallbackCode
  const friendlyMessages: Record<string, string> = {
    invalid_credentials: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
    invalid_login_credentials: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
    user_already_exists: 'Este e-mail já possui uma conta. Use a opção Entrar.',
    email_exists: 'Este e-mail já possui uma conta. Use a opção Entrar.',
    email_address_invalid: 'Digite um e-mail válido para continuar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 caracteres.',
    password_too_short: 'A senha precisa ter pelo menos 8 caracteres.',
    signup_disabled: 'Novos cadastros estão temporariamente indisponíveis.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    request_rate_limit_exceeded: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    email_not_confirmed: 'Confirme seu e-mail com o código de 6 dígitos antes de entrar.',
    otp_expired: 'Este código expirou ou já foi utilizado. Solicite um novo código.',
    token_already_used: 'Este código já foi utilizado. Solicite um novo código.',
    over_email_send_rate_limit: 'Aguarde alguns instantes antes de solicitar outro código.',
    email_rate_limit_exceeded: 'Aguarde alguns instantes antes de solicitar outro código.',
    password_reset_failed: 'Não foi possível enviar as instruções de recuperação agora.',
    password_update_failed: 'Não foi possível atualizar sua senha agora.',
    access_status_failed: 'Não foi possível verificar o acesso agora.',
  }
  const rawMessage = error.message.trim()
  const message = friendlyMessages[code]
    ?? (/failed to fetch|network|timeout/iu.test(rawMessage)
      ? 'Não foi possível conectar ao serviço. Verifique sua internet e tente novamente.'
      : hideUnknownMessage
        ? friendlyMessages[fallbackCode] ?? 'Não foi possível concluir o acesso.'
        : rawMessage || 'Não foi possível concluir o acesso.')
  return new CommercialAccessError(code, message)
}

function requiresEmailConfirmation(error: ServiceError): boolean {
  if (error.code === 'email_not_confirmed') return true
  return /\bemail(?: address)? not confirmed\b/iu.test(error.message)
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new CommercialAccessError('invalid_server_response', 'O servidor retornou uma resposta inválida.')
  }
  return value as Record<string, unknown>
}

export class CommercialAccessService {
  private readonly client: CommercialClient
  private readonly recoveryClient: CommercialClient
  private readonly bridge: CommercialDesktopBridge
  private readonly deviceDisplayName: string

  constructor(
    client: CommercialClient = getSupabaseClient() as unknown as CommercialClient,
    bridge: CommercialDesktopBridge = desktopBridge,
    deviceDisplayName = 'ResumoSelect no Windows',
    recoveryClient: CommercialClient = client,
  ) {
    this.client = client
    this.recoveryClient = recoveryClient
    this.bridge = bridge
    this.deviceDisplayName = deviceDisplayName
  }

  async initialize(): Promise<CommercialAccessSnapshot> {
    const cached = await this.safeCachedStatus()
    const { data, error } = await this.client.auth.getSession()

    if (error) return fromLicenseStatus(cached, true, error.code ?? 'auth_session_unavailable')
    if (!data.session) return fromLicenseStatus(cached, true, 'authentication_required')

    try {
      const current = await this.readCurrentStatus(data.session.user.id)
      const cachedBelongsToUser = cached.status === 'valid'
        && cached.claims?.userId === data.session.user.id
      if (current && cachedBelongsToUser) return current
      return await this.provision(data.session.user)
    } catch (provisionError) {
      return fromLicenseStatus(cached, true, errorCode(provisionError))
    }
  }

  async refresh(): Promise<CommercialAccessSnapshot> {
    const { data, error } = await this.client.auth.getSession()
    if (error) throw serviceError(error, 'auth_session_unavailable')
    if (!data.session) {
      throw new CommercialAccessError('authentication_required', 'Entre na sua conta para verificar o acesso.')
    }
    const current = await this.readCurrentStatus(data.session.user.id)
    return current ?? this.provision(data.session.user)
  }

  async signUp(fullName: string, email: string, password: string): Promise<CommercialAuthResult> {
    const normalizedFullName = fullName.trim().replace(/\s+/gu, ' ')
    if (normalizedFullName.length < 2 || normalizedFullName.length > 100) {
      throw new CommercialAccessError(
        'invalid_full_name',
        'Digite seu nome completo, com no máximo 100 caracteres.',
      )
    }
    const normalizedEmail = email.trim().toLowerCase()
    const { data, error } = await this.client.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: { full_name: normalizedFullName },
      },
    })
    if (error) throw serviceError(error, 'sign_up_failed')
    if (!data.session) {
      return {
        access: snapshot('offline_unverified', {
          userId: data.user?.id ?? null,
          errorCode: 'email_confirmation_required',
        }),
        needsEmailConfirmation: true,
        confirmationEmail: normalizedEmail,
      }
    }
    return {
      access: await this.provision(data.session.user),
      needsEmailConfirmation: false,
      confirmationEmail: null,
    }
  }

  async verifyEmail(email: string, token: string): Promise<CommercialAuthResult> {
    const normalizedEmail = email.trim().toLowerCase()
    const normalizedToken = token.replace(/\D/gu, '')
    if (!/^\d{6}$/u.test(normalizedToken)) {
      throw new CommercialAccessError('invalid_email_code', 'Digite o código de 6 dígitos recebido por e-mail.')
    }

    const { data, error } = await this.client.auth.verifyOtp({
      email: normalizedEmail,
      token: normalizedToken,
      type: 'signup',
    })
    if (error) throw serviceError(error, 'email_confirmation_failed')
    if (!data.session) {
      throw new CommercialAccessError('invalid_auth_session', 'O e-mail foi confirmado, mas a sessão não pôde ser iniciada.')
    }
    return {
      access: await this.provision(data.session.user),
      needsEmailConfirmation: false,
      confirmationEmail: null,
    }
  }

  async resendConfirmation(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase()
    const { error } = await this.client.auth.resend({
      email: normalizedEmail,
      type: 'signup',
    })
    if (error) throw serviceError(error, 'email_confirmation_resend_failed')
  }

  async requestPasswordReset(email: string, redirectTo: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase()
    if (!/^\S+@\S+\.\S+$/u.test(normalizedEmail)) {
      throw new CommercialAccessError('invalid_email', 'Digite um e-mail válido para continuar.')
    }
    const { error } = await this.recoveryClient.auth.resetPasswordForEmail(
      normalizedEmail,
      { redirectTo },
    )
    if (error) throw serviceError(error, 'password_reset_failed', true)
  }

  async updatePassword(password: string, confirmation: string): Promise<void> {
    const validation = validatePasswordChange(password, confirmation)
    if (validation) throw new CommercialAccessError(validation.code, validation.message)
    const { error } = await this.client.auth.updateUser({ password })
    if (error) throw serviceError(error, 'password_update_failed', true)
  }

  async signIn(email: string, password: string): Promise<CommercialAuthResult> {
    const normalizedEmail = email.trim().toLowerCase()
    const { data, error } = await this.client.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    })
    if (error) {
      if (requiresEmailConfirmation(error)) {
        return {
          access: snapshot('offline_unverified', {
            errorCode: 'email_confirmation_required',
          }),
          needsEmailConfirmation: true,
          confirmationEmail: normalizedEmail,
        }
      }
      throw serviceError(error, 'sign_in_failed')
    }
    if (!data.session) {
      throw new CommercialAccessError('invalid_auth_session', 'A sessão não pôde ser iniciada.')
    }
    return {
      access: await this.provision(data.session.user),
      needsEmailConfirmation: false,
      confirmationEmail: null,
    }
  }

  async signOut(): Promise<CommercialAccessSnapshot> {
    const [{ error }] = await Promise.all([
      this.client.auth.signOut({ scope: 'local' }),
      this.bridge.clearLicense(),
    ])
    if (error) throw serviceError(error, 'sign_out_failed')
    return snapshot('offline_unverified', { offline: true, errorCode: 'authentication_required' })
  }

  private async provision(user: AuthUser): Promise<CommercialAccessSnapshot> {
    const identity = await this.bridge.getInstallationIdentity()
    const requestId = uuid()
    const commonBody = { requestId }

    const trial = await this.invoke('start-trial', commonBody)
    const trialState = accessState(trial.state)
    if (trialState === 'expired') {
      return snapshot('expired', { userId: user.id })
    }

    const activation = await this.invoke('activate-device', {
      ...commonBody,
      deviceHash: identity.deviceHash,
      displayName: this.deviceDisplayName,
    })
    const activationState = accessState(activation.state)
    if (activationState === 'expired') {
      return snapshot('expired', { userId: user.id })
    }

    const envelope = await this.invoke('issue-license', {
      ...commonBody,
      deviceHash: identity.deviceHash,
    })
    if (typeof envelope.payload !== 'string' || typeof envelope.signature !== 'string') {
      throw new CommercialAccessError('invalid_license_envelope', 'A licença recebida é inválida.')
    }

    const installed = await this.bridge.installSignedLicense(JSON.stringify({
      payload: envelope.payload,
      signature: envelope.signature,
    }))
    const access = fromLicenseStatus(installed, false)
    if (access.state === 'offline_unverified' || access.state === 'expired') {
      throw new CommercialAccessError('license_install_failed', 'A licença recebida não pôde ser validada.')
    }
    return access
  }

  private async invoke(
    name: 'start-trial' | 'activate-device' | 'issue-license',
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const { data, error } = await this.client.functions.invoke(name, { body })
    if (error) throw serviceError(error, `${name}_failed`)
    return record(data)
  }

  private async readCurrentStatus(userId: string): Promise<CommercialAccessSnapshot | null> {
    const { data, error } = await this.client
      .schema('commercial')
      .from('entitlements')
      .select('state, valid_until, grace_until')
      .maybeSingle()
    if (error) throw serviceError(error, 'access_status_failed', true)
    if (!data) return null
    try {
      const status = parseEntitlementStatus(data)
      return snapshot(status.state, {
        userId,
        expiresAt: status.expiresAt,
      })
    } catch {
      throw new CommercialAccessError(
        'invalid_server_response',
        'O servidor retornou uma resposta inválida de acesso.',
      )
    }
  }

  private async safeCachedStatus(): Promise<InstalledLicenseStatus> {
    try {
      return await this.bridge.getLicenseStatus()
    } catch {
      return { status: 'missing' }
    }
  }
}

function errorCode(value: unknown): string {
  if (value instanceof CommercialAccessError) return value.code
  if (value instanceof Error && value.message) return value.message
  return 'commercial_access_unavailable'
}
