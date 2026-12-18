import { useEffect, useId, useRef, type ReactNode } from 'react'

export function Modal({ title, children, onClose, busy = false }: { title: string; children: ReactNode; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog className="native-dialog app-dialog" ref={ref} aria-labelledby={headingId}
    onCancel={(event) => { if (busy) event.preventDefault() }} onClose={() => { if (!ref.current?.open) onClose() }}>
    <div className="dialog-header"><h1 id={headingId}>{title}</h1>
      <button type="button" className="icon-button" aria-label="Fechar" disabled={busy} onClick={() => ref.current?.close()}>×</button></div>
    {children}
  </dialog>
}
