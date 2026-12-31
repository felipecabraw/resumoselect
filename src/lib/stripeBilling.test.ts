import { describe, expect, it } from 'vitest'

import {
  FREEMIUM_CLOSED_SOURCE_NOTICE,
  FREEMIUM_INVITE_MESSAGE,
  OPEN_SOURCE_RESUMOS_NOTICE,
  resolveStripeReturnBaseUrl,
} from './stripeBilling'

describe('stripeBilling helpers and licensing copy', () => {
  it('uses the current HTTPS origin on the web portal', () => {
    expect(resolveStripeReturnBaseUrl('https://resumoselect.vercel.app')).toBe('https://resumoselect.vercel.app/')
    expect(resolveStripeReturnBaseUrl('https://custom.example.com/')).toBe('https://custom.example.com/')
  })

  it('falls back to the public HTTPS portal URL when invoked from Tauri desktop origins', () => {
    expect(resolveStripeReturnBaseUrl('http://tauri.localhost')).toBe('https://resumoselect.vercel.app/')
    expect(resolveStripeReturnBaseUrl('tauri://localhost')).toBe('https://resumoselect.vercel.app/')
    expect(resolveStripeReturnBaseUrl('http://localhost:1420')).toBe('https://resumoselect.vercel.app/')
  })

  it('exposes explicit MIT open-source vs Freemium closed-source notices', () => {
    expect(OPEN_SOURCE_RESUMOS_NOTICE).toContain('MIT')
    expect(OPEN_SOURCE_RESUMOS_NOTICE).toContain('ilimitado')
    expect(FREEMIUM_CLOSED_SOURCE_NOTICE).toContain('código fechado')
    expect(FREEMIUM_INVITE_MESSAGE).toContain('valor simbólico')
  })
})
