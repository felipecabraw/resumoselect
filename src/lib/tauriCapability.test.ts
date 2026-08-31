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

  it('allows only the Mercado Pago origins required by test card fields', async () => {
    const raw = await readFile(resolve(process.cwd(), 'src-tauri/tauri.conf.json'), 'utf8')
    const config = JSON.parse(raw) as {
      app?: { security?: { csp?: string; devCsp?: string } }
    }
    for (const policy of [config.app?.security?.csp, config.app?.security?.devCsp]) {
      expect(policy).toContain('https://sdk.mercadopago.com')
      expect(policy).toContain('https://secure-fields-stg.mercadopago.com')
      expect(policy).toContain('https://api-static.mercadopago.com')
      expect(policy).toContain('https://api.mercadolibre.com')
      expect(policy).toContain('https://http2.mlstatic.com')
    }
  })

  it('allows secure-field connections as well as frames', async () => {
    const raw = await readFile(resolve(process.cwd(), 'src-tauri/tauri.conf.json'), 'utf8')
    const config = JSON.parse(raw) as {
      app?: { security?: { csp?: string; devCsp?: string } }
    }

    for (const policy of [config.app?.security?.csp, config.app?.security?.devCsp]) {
      const connectSource = policy?.match(/connect-src ([^;]+)/u)?.[1] ?? ''
      expect(connectSource).toContain('https://secure-fields.mercadopago.com')
      expect(connectSource).toContain('https://secure-fields-stg.mercadopago.com')
    }
  })
})
