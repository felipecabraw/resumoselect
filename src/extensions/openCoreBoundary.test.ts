import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { extensionRegistry } from './index'

describe('open-core extension boundary', () => {
  it('defaults to the MIT open-source no-op registry with zero bundled proprietary modules', () => {
    expect(extensionRegistry.edition).toBe('oss')
    expect(extensionRegistry.enabled).toBe(false)
    expect(extensionRegistry.modules).toEqual([])
    expect(extensionRegistry.isModuleUnlocked('any-module', ['pro'])).toBe(false)
  })

  it('keeps private pro modules and internal .prd roadmaps strictly excluded from git', async () => {
    const gitignore = await readFile(resolve(process.cwd(), '.gitignore'), 'utf8')
    expect(gitignore).toMatch(/^\/pro\/$/mu)
    expect(gitignore).toMatch(/^\*\.prd$/mu)
  })

  it('resolves @resumoselect/extensions-provider safely to the OSS stub when pro/ is absent', async () => {
    const viteConfig = await readFile(resolve(process.cwd(), 'vite.config.ts'), 'utf8')
    expect(viteConfig).toContain('@resumoselect/extensions-provider')
    expect(viteConfig).toContain('src/extensions/ossRegistry.ts')
    expect(viteConfig).toContain('RESUMOSELECT_EDITION')
  })
})
