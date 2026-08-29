import { describe, expect, it } from 'vitest'

import { buildWebAuthCallbackUrl, buildWebPortalUrl } from './webPortal'

describe('web portal links', () => {
  it('builds an account route from the configured HTTPS portal', () => {
    expect(buildWebPortalUrl('https://app.resumoselect.example/')).toBe(
      'https://app.resumoselect.example/#/conta',
    )
  })

  it('keeps localhost available for development and rejects unsafe URLs', () => {
    expect(buildWebPortalUrl('http://localhost:4173', 'assinar?plan=annual')).toBe(
      'http://localhost:4173/#/assinar?plan=annual',
    )
    expect(buildWebPortalUrl('http://app.resumoselect.example')).toBeNull()
    expect(buildWebPortalUrl('javascript:alert(1)')).toBeNull()
  })

  it('builds the stable HTTPS recovery callback for the web portal', () => {
    expect(buildWebAuthCallbackUrl('https://app.resumoselect.example/')).toBe(
      'https://app.resumoselect.example/auth/callback?flow=recovery',
    )
    expect(buildWebAuthCallbackUrl('http://app.resumoselect.example')).toBeNull()
    expect(buildWebAuthCallbackUrl('javascript:alert(1)')).toBeNull()
  })
})
