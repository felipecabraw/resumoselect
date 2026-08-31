import { describe, expect, it } from 'vitest'

import { parseEntitlementStatus } from './accessStatus'

describe('parseEntitlementStatus', () => {
  it('maps an active entitlement without changing its server expiry', () => {
    expect(parseEntitlementStatus({
      state: 'active',
      valid_until: '2026-09-29T12:00:00.000Z',
      grace_until: null,
    }, new Date('2026-08-29T12:00:00.000Z'))).toEqual({
      state: 'active',
      expiresAt: '2026-09-29T12:00:00.000Z',
    })
  })

  it('keeps a past-due account active only inside the server grace period', () => {
    const row = {
      state: 'past_due',
      valid_until: '2026-08-29T12:00:00.000Z',
      grace_until: '2026-09-02T12:00:00.000Z',
    }
    expect(parseEntitlementStatus(row, new Date('2026-08-30T12:00:00.000Z'))).toEqual({
      state: 'grace',
      expiresAt: '2026-09-02T12:00:00.000Z',
    })
    expect(parseEntitlementStatus(row, new Date('2026-09-03T12:00:00.000Z'))).toEqual({
      state: 'expired',
      expiresAt: '2026-08-29T12:00:00.000Z',
    })
  })

  it('rejects an unknown or malformed entitlement response', () => {
    expect(() => parseEntitlementStatus({
      state: 'not-a-real-state',
      valid_until: null,
      grace_until: null,
    })).toThrow('Resposta de acesso inválida.')
  })
})
