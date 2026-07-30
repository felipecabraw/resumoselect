import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('Tauri main-window capability', () => {
  it('allows protected close while denying frontend access to the DevTools toggle', async () => {
    const raw = await readFile(resolve(process.cwd(), 'src-tauri/capabilities/default.json'), 'utf8')
    const capability = JSON.parse(raw) as { permissions?: string[] }

    expect(capability.permissions).toContain('core:window:allow-destroy')
    expect(capability.permissions).toContain('core:webview:deny-internal-toggle-devtools')
  })
})
