// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { setAnalyticsConsent, readAnalyticsConsent, syncAnalytics } from './analytics'

describe('optional public analytics', () => {
  beforeEach(() => {
    localStorage.clear()
    document.head.innerHTML = ''
    window.history.replaceState({}, '', '/')
    setAnalyticsConsent('denied', 'G-ABC1234567')
    localStorage.clear()
  })
  it('does not contact Google without explicit permission', () => {
    syncAnalytics('G-ABC1234567')
    expect(document.querySelector('script')).toBeNull()
    expect(readAnalyticsConsent()).toBeNull()
  })
  it('loads once after consent and disables collection after revocation', () => {
    setAnalyticsConsent('granted', 'G-ABC1234567')
    syncAnalytics('G-ABC1234567')
    expect(document.querySelectorAll('script[data-resumoselect-ga]')).toHaveLength(1)
    setAnalyticsConsent('denied', 'G-ABC1234567')
    expect(document.querySelector('script')).toBeNull()
    expect(Reflect.get(window, 'ga-disable-G-ABC1234567')).toBe(true)
  })
  it('excludes recovery URLs and authenticated routes even with consent', () => {
    localStorage.setItem('resumoselect-analytics-consent-v1', 'granted')
    for (const path of ['/auth/callback?code=secret', '/#/conta', '/?token=secret', '/#/entrar', '/#access_token=secret&type=recovery']) {
      window.history.replaceState({}, '', path)
      syncAnalytics('G-ABC1234567')
      expect(document.querySelector('script')).toBeNull()
    }
  })
  it('rejects invalid measurement IDs', () => {
    setAnalyticsConsent('granted', 'bad-id')
    expect(document.querySelector('script')).toBeNull()
  })
})
