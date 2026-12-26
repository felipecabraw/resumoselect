// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppMenu } from './AppMenu'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
})

describe('AppMenu quick controls', () => {
  it('places the Avisos icon immediately to the right of the dark-mode moon button at the right edge', () => {
    const onOpenAnnouncements = vi.fn()
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <AppMenu
          groups={[{ label: 'Arquivo', actions: [{ label: 'Novo', onSelect: vi.fn() }] }]}
          quickControls={{
            showSidebar: true,
            showInspector: true,
            isDark: false,
            unreadAnnouncementsCount: 2,
            onToggleSidebar: vi.fn(),
            onToggleInspector: vi.fn(),
            onToggleTheme: vi.fn(),
            onOpenAnnouncements,
          }}
        />,
      )
    })

    const quickButtons = [...container.querySelectorAll<HTMLButtonElement>('.app-menu-quick button')]
    const themeBtn = quickButtons.find((btn) => btn.getAttribute('aria-label')?.includes('tema escuro'))
    const announcementsBtn = quickButtons.at(-1)

    expect(themeBtn).toBeDefined()
    expect(announcementsBtn?.classList.contains('menu-quick-btn--announcements')).toBe(true)
    expect(quickButtons.indexOf(announcementsBtn!)).toBe(quickButtons.indexOf(themeBtn!) + 1)
    expect(announcementsBtn?.querySelector('.menu-quick-badge')).not.toBeNull()

    act(() => { announcementsBtn?.click() })
    expect(onOpenAnnouncements).toHaveBeenCalledOnce()
  })
})
