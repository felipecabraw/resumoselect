import { useEffect, useState } from 'react'
import * as CookieConsentFramework from 'vanilla-cookieconsent'
import 'vanilla-cookieconsent/dist/cookieconsent.css'

import { initializeCookieConsent } from './cookieConfig'
import './public.css'

export function CookieConsent() {
  const [hasConfiguredCookies, setHasConfiguredCookies] = useState(false)

  useEffect(() => {
    let mounted = true
    const markConfigured = () => { if (mounted) setHasConfiguredCookies(true) }
    void initializeCookieConsent().then(() => {
      if (mounted) setHasConfiguredCookies(CookieConsentFramework.validConsent())
    })
    window.addEventListener('cc:onFirstConsent', markConfigured)
    window.addEventListener('cc:onConsent', markConfigured)
    window.addEventListener('cc:onChange', markConfigured)
    return () => {
      mounted = false
      window.removeEventListener('cc:onFirstConsent', markConfigured)
      window.removeEventListener('cc:onConsent', markConfigured)
      window.removeEventListener('cc:onChange', markConfigured)
    }
  }, [])

  if (hasConfiguredCookies) return null

  return <button className="cookie-preferences" type="button" onClick={() => CookieConsentFramework.showPreferences()}>
    Preferências de cookies
  </button>
}
