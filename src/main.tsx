import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

async function bootstrap() {
  const params = new URLSearchParams(window.location.search)
  const isCaptureWindow = params.get('capture') === '1'
  const isDesktopRuntime = '__TAURI_INTERNALS__' in window
  const isAppPreview = params.get('app') === '1'

  if (isDesktopRuntime || isAppPreview || isCaptureWindow) {
    const root = createRoot(document.getElementById('root')!)
    const [{ default: App }, { CaptureApp }, { installProductionInspectionGuards }] = await Promise.all([
      import('./App.tsx'),
      import('./CaptureApp.tsx'),
      import('./lib/productionHardening.ts'),
    ])

    installProductionInspectionGuards()

    if (isCaptureWindow) {
      document.documentElement.classList.add('capture-mode')
    }

    root.render(
      <StrictMode>
        {isCaptureWindow ? <CaptureApp /> : <App />}
      </StrictMode>,
    )
    return
  }

  const { CookieConsent } = await import('./web/CookieConsent.tsx')
  const consentRoot = document.createElement('div')
  document.body.append(consentRoot)
  createRoot(consentRoot).render(<StrictMode><CookieConsent /></StrictMode>)
  if (document.body.hasAttribute('data-public-page')) return
  const { updatePortalMetadata } = await import('./web/pageMetadata.ts')
  updatePortalMetadata()
  window.addEventListener('hashchange', updatePortalMetadata)
  const { WebPortal } = await import('./web/WebPortal.tsx')
  const root = createRoot(document.getElementById('root')!)
  root.render(
    <StrictMode>
      <WebPortal />
    </StrictMode>,
  )
}

void bootstrap()
