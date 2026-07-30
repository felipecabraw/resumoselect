import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('packaged DevTools policy', () => {
  it('does not compile the Tauri production DevTools feature', async () => {
    const cargo = await readFile(
      resolve(process.cwd(), 'src-tauri/Cargo.toml'),
      'utf8',
    )
    const tauriDependency = cargo.match(/^tauri\s*=\s*\{[^\n]+\}$/mu)?.[0]
    expect(tauriDependency).toBeDefined()
    expect(tauriDependency).not.toMatch(/features\s*=\s*\[[^\]]*"devtools"/u)
  })

  it('enables the capture inspector only for debug assertions', async () => {
    const source = await readFile(
      resolve(process.cwd(), 'src-tauri/src/lib.rs'),
      'utf8',
    )
    expect(source).toContain('.devtools(cfg!(debug_assertions))')
  })

  it('explicitly disables the main-window inspector in release configuration', async () => {
    const raw = await readFile(
      resolve(process.cwd(), 'src-tauri/tauri.release.conf.json'),
      'utf8',
    )
    const config = JSON.parse(raw) as {
      app?: { windows?: Array<{ devtools?: boolean }> }
    }
    expect(config.app?.windows?.[0]?.devtools).toBe(false)
  })
})
