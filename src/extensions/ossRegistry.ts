import type { ExtensionRegistry } from './contracts'

/**
 * Default Open-Source (MIT) extension provider.
 * Official builds with private modules override the `@resumoselect/extensions-provider`
 * Vite alias at build time without exposing proprietary source code in the public repository.
 */
export const extensionRegistry: ExtensionRegistry = {
  edition: 'oss',
  enabled: false,
  modules: [],
  isModuleUnlocked: () => false,
}
