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
import { getSupabaseClient } from './supabase'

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
    signUp: (credentials: { email: string; password: string }) => Promise<{
      data: { user: AuthUser | null; session: AuthSession | null }
      error: ServiceError | null
    }>
    signInWithPassword: (credentials: { email: string; password: string }) => Promise<{
      data: { user: AuthUser | null; session: AuthSession | null }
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

function serviceError(error: ServiceError, fallbackCode: string): CommercialAccessError {
  return new CommercialAccessError(error.code ?? fallbackCode, error.message)
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new CommercialAccessError('invalid_server_response', 'O servidor retornou uma resposta inválida.')
  }
  return value as Record<string, unknown>
}

export class CommercialAccessService {
  private readonly client: CommercialClient
  private readonly bridge: CommercialDesktopBridge
  private readonly deviceDisplayName: string

  constructor(
    client: CommercialClient = getSupabaseClient() as unknown as CommercialClient,
    bridge: CommercialDesktopBridge = desktopBridge,
    deviceDisplayName = 'ResumoSelect no Windows',
  ) {
    this.client = client
    this.bridge = bridge
    this.deviceDisplayName = deviceDisplayName
  }

  async initialize(): Promise<CommercialAccessSnapshot> {
    const cached = await this.safeCachedStatus()
    const { data, error } = await this.client.auth.getSession()

    if (error) return fromLicenseStatus(cached, true, error.code ?? 'auth_session_unavailable')
    if (!data.session) return fromLicenseStatus(cached, true, 'authentication_required')

    try {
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
    return this.provision(data.session.user)
  }

  async signUp(email: string, password: string): Promise<CommercialAuthResult> {
    const { data, error } = await this.client.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
    })
    if (error) throw serviceError(error, 'sign_up_failed')
    if (!data.session) {
      return {
        access: snapshot('offline_unverified', {
          userId: data.user?.id ?? null,
          errorCode: 'email_confirmation_required',
        }),
        needsEmailConfirmation: true,
      }
    }
    return {
      access: await this.provision(data.session.user),
      needsEmailConfirmation: false,
    }
  }

  async signIn(email: string, password: string): Promise<CommercialAuthResult> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    })
    if (error) throw serviceError(error, 'sign_in_failed')
    if (!data.session) {
      throw new CommercialAccessError('invalid_auth_session', 'A sessão não pôde ser iniciada.')
    }
    return {
      access: await this.provision(data.session.user),
      needsEmailConfirmation: false,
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
