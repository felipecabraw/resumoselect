import { useEffect, useState } from 'react'

type Point = { x: number; y: number }

type Props = {
  onCancel: () => void
  onCapture: (region: { x: number; y: number; width: number; height: number }) => void | Promise<void>
}

export function CaptureOverlay({ onCancel, onCapture }: Props) {
  const [origin, setOrigin] = useState<Point | null>(null)
  const [cursor, setCursor] = useState<Point | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const left = origin && cursor ? Math.min(origin.x, cursor.x) : 0
  const top = origin && cursor ? Math.min(origin.y, cursor.y) : 0
  const width = origin && cursor ? Math.abs(origin.x - cursor.x) : 0
  const height = origin && cursor ? Math.abs(origin.y - cursor.y) : 0

  return (
    <div
      className="capture-overlay"
      onMouseDown={(event) => {
        setOrigin({ x: event.clientX, y: event.clientY })
        setCursor({ x: event.clientX, y: event.clientY })
      }}
      onMouseMove={(event) => {
        if (origin) setCursor({ x: event.clientX, y: event.clientY })
      }}
      onMouseUp={() => {
        if (width > 8 && height > 8) {
          onCapture({ x: left, y: top, width, height })
        } else {
          onCancel()
        }
      }}
    >
      <div className="capture-instructions">Arraste para selecionar a área da imagem</div>
      {origin && cursor && (
        <div
          className="capture-selection"
          style={{
            left,
            top,
            width,
            height,
          }}
        />
      )}
    </div>
  )
}
