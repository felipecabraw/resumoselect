import { useEffect, useRef, useState } from 'react'
import { CaretDown } from '@phosphor-icons/react'

type Action = { label: string; onSelect: () => void; disabled?: boolean; divider?: boolean }

export function AppMenu({ groups }: { groups: Array<{ label: string; actions: Action[] }> }) {
  const [open, setOpen] = useState<string | null>(null)
  const ref = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(null)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [])

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(null)
      ref.current?.querySelector<HTMLButtonElement>(`[data-menu-trigger="${open}"]`)?.focus()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open])

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'ArrowDown') items[(current + 1) % items.length]?.focus()
    else if (event.key === 'ArrowUp') items[(current - 1 + items.length) % items.length]?.focus()
    else if (event.key === 'Home') items[0]?.focus()
    else if (event.key === 'End') items.at(-1)?.focus()
    else return
    event.preventDefault()
  }
  return (
    <nav className="app-menu" aria-label="Menu do aplicativo" ref={ref} onKeyDown={(event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const triggers = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[data-menu-trigger]') ?? [])]
      const group = (document.activeElement as HTMLElement | null)?.closest('.menu-group')
      const current = triggers.findIndex((trigger) => trigger.parentElement === group)
      if (current < 0) return
      const next = (current + (event.key === 'ArrowRight' ? 1 : -1) + triggers.length) % triggers.length
      triggers[next]?.focus()
      if (open) setOpen(triggers[next]?.dataset.menuTrigger ?? null)
      event.preventDefault()
    }}>
      {groups.map((group) => (
        <div className="menu-group" key={group.label}>
          <button
            aria-expanded={open === group.label}
            aria-haspopup="menu"
            data-menu-trigger={group.label}
            onClick={() => setOpen(open === group.label ? null : group.label)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                setOpen(group.label)
                requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('.menu-popover button:not(:disabled)')?.focus())
                event.preventDefault()
              }
            }}
          >
            <span>{group.label}</span><CaretDown aria-hidden="true" size={13} weight="bold" />
          </button>
          {open === group.label && (
            <div className="menu-popover" role="menu" aria-label={group.label} onKeyDown={moveFocus}>
              {group.actions.map((action) => (
                <button
                  className={action.divider ? 'with-divider' : ''}
                  disabled={action.disabled}
                  key={action.label}
                  onClick={() => { action.onSelect(); setOpen(null) }}
                  role="menuitem"
                >{action.label}</button>
              ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  )
}
