import { useCallback, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'

import { CaptureOverlay } from './components/CaptureOverlay'
import { cancelImageCapture, finishImageCapture } from './lib/desktop'
import './index.css'

export function CaptureApp() {
  const [isCapturing, setIsCapturing] = useState(false)

  const handleCapture = useCallback(
    async (region: { x: number; y: number; width: number; height: number }) => {
      if (isCapturing) return
      setIsCapturing(true)
      const window = getCurrentWindow()
      try {
        const [position, scaleFactor] = await Promise.all([window.outerPosition(), window.scaleFactor()])

        await finishImageCapture({
          x: Math.round(position.x + region.x * scaleFactor),
          y: Math.round(position.y + region.y * scaleFactor),
          width: Math.round(region.width * scaleFactor),
          height: Math.round(region.height * scaleFactor),
        })
      } catch {
        await cancelImageCapture()
      } finally {
        setIsCapturing(false)
      }
    },
    [isCapturing],
  )

  return (
    <CaptureOverlay
      onCancel={() => {
        cancelImageCapture()
      }}
      onCapture={handleCapture}
    />
  )
}
