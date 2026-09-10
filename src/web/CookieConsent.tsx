import { useEffect, useRef, useState } from 'react'
import { consentKey, readAnalyticsConsent, setAnalyticsConsent, syncAnalytics, type AnalyticsConsent } from './analytics'
import './public.css'

export function CookieConsent() {
  const [open, setOpen] = useState(() => readAnalyticsConsent() === null)
  const [editing, setEditing] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    syncAnalytics()
    const onRoute = () => syncAnalytics()
    const onStorage = (event: StorageEvent) => { if (event.key === consentKey || event.key === null) syncAnalytics() }
    window.addEventListener('hashchange', onRoute)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener('hashchange', onRoute); window.removeEventListener('storage', onStorage) }
  }, [])
  useEffect(() => { if (open && editing) panel.current?.focus() }, [open, editing])
  const choose = (choice: AnalyticsConsent) => {
    setAnalyticsConsent(choice)
    setOpen(false)
    if (editing) trigger.current?.focus()
  }
  return <>
    <button ref={trigger} type="button" className="cookie-preferences" onClick={() => { setEditing(true); setOpen(true) }} aria-expanded={open}>Preferências de cookies</button>
    {open && <section ref={panel} tabIndex={-1} className="cookie-panel" role="region" aria-labelledby="cookie-title">
      <h2 id="cookie-title">Sua escolha de privacidade</h2>
      <p>O armazenamento essencial mantém sua sessão e preferências. Com sua autorização, usamos cookies do Google Analytics para entender visitas ao site. Você pode recusar e continuar usando todos os recursos.</p>
      <a href="/privacidade">Leia a Política de Privacidade</a>
      <div className="cookie-actions"><button type="button" onClick={() => choose('denied')}>Recusar opcionais</button><button type="button" onClick={() => choose('granted')}>Aceitar analytics</button>{editing && <button type="button" onClick={() => { setOpen(false); trigger.current?.focus() }}>Fechar</button>}</div>
    </section>}
  </>
}
