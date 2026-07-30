/**
 * Pure entitlement policy for the application.
 *
 * Keep this module free of React, Tauri and network dependencies so the same
 * policy can be used by UI guards, commands and tests without duplicating
 * licensing rules.
 */

export const ENTITLEMENT_STATES = [
  'loading',
  'trialing',
  'active',
  'grace',
  'founder',
  'launch_free',
  'expired',
  'offline_unverified',
  'owner',
] as const

export type EntitlementState = (typeof ENTITLEMENT_STATES)[number]

export const CAPABILITIES = [
  'read',
  'export',
  'backup',
  'diagnostics',
  'create',
  'edit',
  'delete',
  'capture',
  'ocr',
  'import',
  'restore',
] as const

export type Capability = (typeof CAPABILITIES)[number]
export type CapabilitySet = Readonly<Record<Capability, boolean>>

const FULL_ACCESS: CapabilitySet = Object.freeze({
  read: true,
  export: true,
  backup: true,
  diagnostics: true,
  create: true,
  edit: true,
  delete: true,
  capture: true,
  ocr: true,
  import: true,
  restore: true,
})

const READ_ONLY_ACCESS: CapabilitySet = Object.freeze({
  read: true,
  export: true,
  backup: true,
  diagnostics: true,
  create: false,
  edit: false,
  delete: false,
  capture: false,
  ocr: false,
  import: false,
  restore: false,
})

const POLICY: Readonly<Record<EntitlementState, CapabilitySet>> = Object.freeze({
  loading: READ_ONLY_ACCESS,
  trialing: FULL_ACCESS,
  active: FULL_ACCESS,
  grace: FULL_ACCESS,
  founder: FULL_ACCESS,
  launch_free: FULL_ACCESS,
  expired: READ_ONLY_ACCESS,
  offline_unverified: READ_ONLY_ACCESS,
  owner: FULL_ACCESS,
})

export function capabilitiesFor(state: EntitlementState): CapabilitySet {
  return POLICY[state]
}

export function canUse(state: EntitlementState, capability: Capability): boolean {
  return POLICY[state][capability]
}

export function hasFullAccess(state: EntitlementState): boolean {
  return state === 'trialing'
    || state === 'active'
    || state === 'grace'
    || state === 'founder'
    || state === 'launch_free'
    || state === 'owner'
}

export function hasReadOnlyAccess(state: EntitlementState): boolean {
  return !hasFullAccess(state)
}
