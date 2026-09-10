export type AnalyticsConsent = 'granted' | 'denied'
export const consentKey = 'resumoselect-analytics-consent-v1'
const configuredId = import.meta.env.VITE_GA_MEASUREMENT_ID ?? ''
type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void }

export function readAnalyticsConsent(): AnalyticsConsent | null {
  try {
    const value = localStorage.getItem(consentKey)
    return value === 'granted' || value === 'denied' ? value : null
  } catch { return null }
}

export function isPublicAnalyticsPage(): boolean {
  return !('__TAURI_INTERNALS__' in window) && !location.search
    && ['/', '/privacidade', '/termos', '/obrigado'].includes(location.pathname.replace(/\/$/, '') || '/')
    && ['', '#/inicio', '#inicio', '#metodo', '#como-funciona', '#recursos', '#preco', '#depoimentos', '#perguntas', '#produto-real', '#privacidade'].includes(location.hash)
}

function stopAnalytics(id: string) {
  if (!/^G-[A-Z0-9]+$/.test(id)) return
  Reflect.set(window, `ga-disable-${id}`, true)
  document.querySelector('script[data-resumoselect-ga]')?.remove()
  // Clear only our GA cookies, including parent-domain cookies; retain authentication.
  const parts = location.hostname.split('.')
  for (const entry of document.cookie.split(';')) {
    const name = entry.trim().split('=')[0]
    if (name !== '_ga' && !name.startsWith('_ga_')) continue
    document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`
    for (let i = 0; i < parts.length - 1; i++) {
      document.cookie = `${name}=; Max-Age=0; path=/; domain=${parts.slice(i).join('.')}; SameSite=Lax`
    }
  }
}

export function syncAnalytics(id = configuredId, choice = readAnalyticsConsent()) {
  if (!/^G-[A-Z0-9]+$/.test(id)) return
  if (choice !== 'granted' || !isPublicAnalyticsPage()) { stopAnalytics(id); return }
  if (document.querySelector('script[data-resumoselect-ga]')) return
  Reflect.set(window, `ga-disable-${id}`, false)
  const target = window as AnalyticsWindow
  target.dataLayer = []
  // Google's gtag queue consumes Arguments objects, not arrays.
  // eslint-disable-next-line prefer-rest-params
  target.gtag = function () { target.dataLayer?.push(arguments) }
  target.gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
  target.gtag('js', new Date())
  target.gtag('config', id, {
    send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
    page_location: `${location.origin}${location.pathname}`, page_referrer: '',
  })
  target.gtag('event', 'page_view', { page_location: `${location.origin}${location.pathname}`, page_title: document.title, page_referrer: '' })
  const script = document.createElement('script')
  script.async = true
  script.dataset.resumoselectGa = id
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`
  script.onerror = () => script.remove()
  document.head.append(script)
}

export function setAnalyticsConsent(choice: AnalyticsConsent, id = configuredId) {
  try { localStorage.setItem(consentKey, choice) } catch { /* Keep the choice for this page even when storage is unavailable. */ }
  syncAnalytics(id, choice)
}
