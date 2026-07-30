import { describe, expect, it } from 'vitest'

import {
  CAPABILITIES,
  ENTITLEMENT_STATES,
  canUse,
  capabilitiesFor,
  hasFullAccess,
  hasReadOnlyAccess,
  type Capability,
  type EntitlementState,
} from './entitlement'

const FULL_ACCESS_STATES: EntitlementState[] = [
  'trialing',
  'active',
  'grace',
  'founder',
  'launch_free',
  'owner',
]

const READ_ONLY_STATES: EntitlementState[] = [
  'loading',
  'expired',
  'offline_unverified',
]

const SAFE_CAPABILITIES: Capability[] = [
  'read',
  'export',
  'backup',
  'diagnostics',
]

const MUTATING_CAPABILITIES: Capability[] = [
  'create',
  'edit',
  'delete',
  'capture',
  'ocr',
  'import',
  'restore',
]

describe('entitlement policy', () => {
  it.each(FULL_ACCESS_STATES)('grants every capability while %s', (state) => {
    expect(capabilitiesFor(state)).toEqual(
      Object.fromEntries(CAPABILITIES.map((capability) => [capability, true])),
    )
    expect(hasFullAccess(state)).toBe(true)
    expect(hasReadOnlyAccess(state)).toBe(false)
  })

  it.each(READ_ONLY_STATES)(
    'keeps user-owned data accessible while %s',
    (state) => {
      for (const capability of SAFE_CAPABILITIES) {
        expect(canUse(state, capability)).toBe(true)
      }
    },
  )

  it.each(READ_ONLY_STATES)(
    'blocks mutations and content ingestion while %s',
    (state) => {
      for (const capability of MUTATING_CAPABILITIES) {
        expect(canUse(state, capability)).toBe(false)
      }
      expect(hasFullAccess(state)).toBe(false)
      expect(hasReadOnlyAccess(state)).toBe(true)
    },
  )

  it('matches the complete list of supported states', () => {
    expect(ENTITLEMENT_STATES).toEqual([
      'loading',
      'trialing',
      'active',
      'grace',
      'founder',
      'launch_free',
      'expired',
      'offline_unverified',
      'owner',
    ])
  })

  it('returns immutable shared policy objects', () => {
    expect(Object.isFrozen(capabilitiesFor('active'))).toBe(true)
    expect(Object.isFrozen(capabilitiesFor('expired'))).toBe(true)
  })
})
