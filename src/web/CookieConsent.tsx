import { useEffect } from 'react'
import * as CookieConsentFramework from 'vanilla-cookieconsent'
import 'vanilla-cookieconsent/dist/cookieconsent.css'

import { initializeCookieConsent } from './cookieConfig'
import './public.css'

export function CookieConsent() {
  useEffect(() => { void initializeCookieConsent() }, [])
  return <button className="cookie-preferences" type="button" onClick={() => CookieConsentFramework.showPreferences()}>
    Preferências de cookies
  </button>
}
