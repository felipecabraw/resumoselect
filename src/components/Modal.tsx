import { X } from '@phosphor-icons/react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  busy = false,
  className = '',
}: {
  title: string
  subtitle?: string
  children: ReactNode
  onClose: () => void
  busy?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      className={`native-dialog app-dialog ${className}`.trim()}
      ref={ref}
      aria-labelledby={headingId}
      onCancel={(event) => {
        if (busy) event.preventDefault()
      }}
      onClose={() => {
        if (!ref.current?.open) onClose()
      }}
    >
      <div className="dialog-header">
        <div className="dialog-header-copy">
          <h1 id={headingId}>{title}</h1>
          {subtitle && <p className="dialog-subtitle">{subtitle}</p>}
        </div>
        <button
          type="button"
          className="icon-button dialog-close-btn"
          aria-label="Fechar"
          disabled={busy}
          onClick={() => ref.current?.close()}
        >
          <X aria-hidden="true" size={15} weight="bold" />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
