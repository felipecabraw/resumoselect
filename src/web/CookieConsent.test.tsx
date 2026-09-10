// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { CookieConsent } from './CookieConsent'
import { consentKey } from './analytics'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
describe('cookie choices', () => {
  it('lets a visitor refuse, reopen preferences, and opt in', () => {
    localStorage.clear()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const click = (text: string) => {
      const button = [...container.querySelectorAll('button')].find(item => item.textContent === text)
      expect(button).toBeDefined()
      act(() => button!.click())
    }
    try {
      act(() => root.render(<CookieConsent />))
      click('Recusar opcionais')
      expect(localStorage.getItem(consentKey)).toBe('denied')
      expect(container.querySelector('.cookie-panel')).toBeNull()
      click('Preferências de cookies')
      expect(document.activeElement).toBe(container.querySelector('.cookie-panel'))
      click('Aceitar analytics')
      expect(localStorage.getItem(consentKey)).toBe('granted')
      expect(document.querySelector('script[data-resumoselect-ga]')).toBeNull()
    } finally { act(() => root.unmount()); container.remove(); localStorage.clear() }
  })
})
