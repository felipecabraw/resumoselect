import type { EntitlementState } from './entitlement'

export type RemoteEntitlement = {
  state: unknown
  valid_until: unknown
  grace_until: unknown
}

export type ParsedEntitlementStatus = {
  state: EntitlementState
  expiresAt: string | null
}

function record(value: unknown): RemoteEntitlement {
  if (!value || typeof value !== 'object') throw new Error('Resposta de acesso inválida.')
  const row = value as Partial<RemoteEntitlement>
  if (!('state' in row) || !('valid_until' in row) || !('grace_until' in row)) {
    throw new Error('Resposta de acesso inválida.')
  }
  return row as RemoteEntitlement
}

function dateValue(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' || !value.trim() || Number.isNaN(Date.parse(value))) {
    throw new Error('Resposta de acesso inválida.')
  }
  return value
}

export function parseEntitlementStatus(
  value: unknown,
  now = new Date(),
): ParsedEntitlementStatus {
  const row = record(value)
  const validUntil = dateValue(row.valid_until)
  const graceUntil = dateValue(row.grace_until)
  const rawState = row.state
  const nowMs = now.getTime()
  if (Number.isNaN(nowMs)) throw new Error('Resposta de acesso inválida.')

  if (rawState === 'owner' || rawState === 'founder' || rawState === 'launch_free') {
    return { state: rawState, expiresAt: null }
  }

  if (typeof rawState !== 'string' || !validUntil) {
    throw new Error('Resposta de acesso inválida.')
  }

  if (rawState === 'past_due' || rawState === 'grace_period') {
    if (graceUntil && nowMs < Date.parse(graceUntil)) {
      return { state: 'grace', expiresAt: graceUntil }
    }
    return { state: 'expired', expiresAt: validUntil }
  }

  if (rawState === 'canceled' || rawState === 'expired') {
    return { state: 'expired', expiresAt: validUntil }
  }
  if (rawState !== 'trialing' && rawState !== 'active') {
    throw new Error('Resposta de acesso inválida.')
  }
  if (nowMs >= Date.parse(validUntil)) {
    return { state: 'expired', expiresAt: validUntil }
  }
  return { state: rawState, expiresAt: validUntil }
}
