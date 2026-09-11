import { useEffect } from 'react'
import * as CookieConsentFramework from 'vanilla-cookieconsent'
import 'vanilla-cookieconsent/dist/cookieconsent.css'

import { initializeCookieConsent } from './cookieConfig'
import './public.css'

export function CookieConsent() {
  useEffect(() => {
    const handlePreferenceClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest('[data-cookie-preferences]')) return
      event.preventDefault()
      void initializeCookieConsent().then(() => CookieConsentFramework.showPreferences())
    }

    document.addEventListener('click', handlePreferenceClick)
    void initializeCookieConsent()
    return () => {
      document.removeEventListener('click', handlePreferenceClick)
    }
  }, [])

  return null
}
