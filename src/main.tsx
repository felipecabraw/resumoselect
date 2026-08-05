import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

async function bootstrap() {
  const params = new URLSearchParams(window.location.search)
  const isCaptureWindow = params.get('capture') === '1'
  const isDesktopRuntime = '__TAURI_INTERNALS__' in window
  const isAppPreview = params.get('app') === '1'
  const root = createRoot(document.getElementById('root')!)

  if (isDesktopRuntime || isAppPreview || isCaptureWindow) {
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

  const { LandingPage } = await import('./landing/LandingPage.tsx')
  root.render(
    <StrictMode>
      <LandingPage />
    </StrictMode>,
  )
}

void bootstrap()
