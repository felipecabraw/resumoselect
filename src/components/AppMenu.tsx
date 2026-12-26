import { useEffect, useRef, useState } from 'react'
import { Bell, CaretDown, CloudCheck, Heart, Moon, SidebarSimple, Sun, UserCircle } from '@phosphor-icons/react'

type Action = { label: string; onSelect: () => void; disabled?: boolean; divider?: boolean }

export type AppMenuQuickControls = {
  showSidebar: boolean
  showInspector: boolean
  isDark: boolean
  isSignedIn?: boolean
  unreadAnnouncementsCount?: number
  onOpenAccount?: () => void
  onOpenPixSupport?: () => void
  onOpenAnnouncements?: () => void
  onToggleSidebar: () => void
  onToggleInspector: () => void
  onToggleTheme: () => void
}

export function AppMenu({
  groups,
  quickControls,
}: {
  groups: Array<{ label: string; actions: Action[] }>
  quickControls?: AppMenuQuickControls
}) {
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
    <nav
      className="app-menu"
      aria-label="Menu do aplicativo"
      ref={ref}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        const triggers = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[data-menu-trigger]') ?? [])]
        const group = (document.activeElement as HTMLElement | null)?.closest('.menu-group')
        const current = triggers.findIndex((trigger) => trigger.parentElement === group)
        if (current < 0) return
        const next = (current + (event.key === 'ArrowRight' ? 1 : -1) + triggers.length) % triggers.length
        triggers[next]?.focus()
        if (open) setOpen(triggers[next]?.dataset.menuTrigger ?? null)
        event.preventDefault()
      }}
    >
      <div className="app-menu-groups">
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
                  requestAnimationFrame(() =>
                    ref.current?.querySelector<HTMLButtonElement>('.menu-popover button:not(:disabled)')?.focus(),
                  )
                  event.preventDefault()
                }
              }}
            >
              <span>{group.label}</span>
              <CaretDown aria-hidden="true" size={11} weight="bold" />
            </button>
            {open === group.label && (
              <div className="menu-popover" role="menu" aria-label={group.label} onKeyDown={moveFocus}>
                {group.actions.map((action) => (
                  <button
                    className={action.divider ? 'with-divider' : ''}
                    disabled={action.disabled}
                    key={action.label}
                    onClick={() => {
                      action.onSelect()
                      setOpen(null)
                    }}
                    role="menuitem"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {quickControls && (
        <div className="app-menu-quick" aria-label="Ações rápidas e controles de visualização">
          {quickControls.onOpenPixSupport && (
            <button
              type="button"
              className="menu-pill-btn menu-pill-btn--pix"
              onClick={quickControls.onOpenPixSupport}
              title="Apoie o ResumoSelect via Pix"
            >
              <Heart aria-hidden="true" size={13} weight="fill" />
              <span>Apoiar via Pix</span>
            </button>
          )}
          {quickControls.onOpenAccount && (
            <button
              type="button"
              className={`menu-pill-btn menu-pill-btn--account ${quickControls.isSignedIn ? 'is-signed-in' : ''}`}
              onClick={quickControls.onOpenAccount}
              title={
                quickControls.isSignedIn
                  ? 'Conta conectada para sincronização na nuvem'
                  : 'Login opcional e gratuito para salvar seus resumos na nuvem'
              }
            >
              {quickControls.isSignedIn ? (
                <CloudCheck aria-hidden="true" size={14} weight="fill" />
              ) : (
                <UserCircle aria-hidden="true" size={14} weight="duotone" />
              )}
              <span>{quickControls.isSignedIn ? 'Conta conectada' : 'Entrar na nuvem'}</span>
            </button>
          )}
          {(quickControls.onOpenPixSupport || quickControls.onOpenAccount) && (
            <span className="menu-quick-divider" aria-hidden="true" />
          )}
          <button
            type="button"
            className={`menu-quick-btn ${quickControls.showSidebar ? 'is-active' : ''}`}
            aria-pressed={quickControls.showSidebar}
            aria-label={quickControls.showSidebar ? 'Ocultar barra lateral' : 'Mostrar barra lateral'}
            title={quickControls.showSidebar ? 'Ocultar barra lateral' : 'Mostrar barra lateral'}
            onClick={quickControls.onToggleSidebar}
          >
            <SidebarSimple aria-hidden="true" size={15} weight={quickControls.showSidebar ? 'fill' : 'regular'} />
          </button>
          <button
            type="button"
            className={`menu-quick-btn menu-quick-btn--right ${quickControls.showInspector ? 'is-active' : ''}`}
            aria-pressed={quickControls.showInspector}
            aria-label={quickControls.showInspector ? 'Ocultar painel de detalhes' : 'Mostrar painel de detalhes'}
            title={quickControls.showInspector ? 'Ocultar painel de detalhes' : 'Mostrar painel de detalhes'}
            onClick={quickControls.onToggleInspector}
          >
            <SidebarSimple aria-hidden="true" size={15} weight={quickControls.showInspector ? 'fill' : 'regular'} />
          </button>
          <span className="menu-quick-divider" aria-hidden="true" />
          <button
            type="button"
            className="menu-quick-btn"
            aria-label={quickControls.isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            title={quickControls.isDark ? 'Tema claro' : 'Tema escuro'}
            onClick={quickControls.onToggleTheme}
          >
            {quickControls.isDark ? (
              <Sun aria-hidden="true" size={15} weight="regular" />
            ) : (
              <Moon aria-hidden="true" size={15} weight="regular" />
            )}
          </button>
          {quickControls.onOpenAnnouncements && (
            <button
              type="button"
              className={`menu-quick-btn menu-quick-btn--announcements ${
                (quickControls.unreadAnnouncementsCount ?? 0) > 0 ? 'has-unread' : ''
              }`}
              aria-label={
                (quickControls.unreadAnnouncementsCount ?? 0) > 0
                  ? `Avisos (${quickControls.unreadAnnouncementsCount} não lido${
                      quickControls.unreadAnnouncementsCount === 1 ? '' : 's'
                    })`
                  : 'Avisos'
              }
              title="Avisos e novidades das atualizações"
              onClick={quickControls.onOpenAnnouncements}
            >
              <Bell
                aria-hidden="true"
                size={15}
                weight={(quickControls.unreadAnnouncementsCount ?? 0) > 0 ? 'fill' : 'regular'}
              />
              {(quickControls.unreadAnnouncementsCount ?? 0) > 0 && (
                <span className="menu-quick-badge" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      )}
    </nav>
  )
}
