import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { CaptureApp } from './CaptureApp.tsx'
import { installProductionInspectionGuards } from './lib/productionHardening.ts'

const isCaptureWindow = new URLSearchParams(window.location.search).get('capture') === '1'
installProductionInspectionGuards()

if (isCaptureWindow) {
  document.documentElement.classList.add('capture-mode')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isCaptureWindow ? <CaptureApp /> : <App />}
  </StrictMode>,
)
