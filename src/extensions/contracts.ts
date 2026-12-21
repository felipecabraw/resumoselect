import type { ComponentType } from 'react'

export type AppEdition = 'oss' | 'pro'

export type ExtensionSlot =
  | 'workspace-tab'
  | 'sidebar-section'
  | 'inspector-widget'
  | 'toolbar-action'
  | 'modal'

export type ExtensionHostContext = {
  appVersion: string
  edition: AppEdition
  activeDocumentId: string | null
  userId: string | null
}

export type ExtensionModuleDescriptor = {
  id: string
  label: string
  slot: ExtensionSlot
  requiresEntitlement: boolean
  Component: ComponentType<{ host: ExtensionHostContext }>
}

export type ExtensionRegistry = {
  readonly edition: AppEdition
  readonly enabled: boolean
  readonly modules: readonly ExtensionModuleDescriptor[]
  isModuleUnlocked: (moduleId: string, activeEntitlements: readonly string[]) => boolean
}
