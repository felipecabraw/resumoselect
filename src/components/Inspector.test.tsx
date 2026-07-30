// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AppPreferences } from '../types'
import { Inspector } from './Inspector'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const preferences: AppPreferences = {
  shortcuts: {
    text: 'Alt + A',
    image: 'Alt + S',
    topic: 'Alt + Q',
    undo: 'Alt + Z',
  },
  shortcutsEnabled: true,
  topicStyle: 'numeric',
  zoom: 100,
  showSidebar: true,
  showInspector: true,
  theme: 'system',
}

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
})

describe('Inspector shortcuts', () => {
  it('shows the active state and a distinct visual tone for each shortcut', () => {
    const onOpenPreferences = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <Inspector
          activeDocument={null}
          onCheckUpdate={vi.fn()}
          onOpenDonation={vi.fn()}
          onOpenPreferences={onOpenPreferences}
          onOpenUpdate={vi.fn()}
          preferences={preferences}
          shortcuts={preferences.shortcuts}
          shortcutsEnabled
          status="Salvo"
          updateStatus="idle"
          updateVersion={null}
        />,
      )
    })

    expect(container.textContent).toContain('Atalhos ativos')
    expect(container.querySelector('.shortcut-list')?.classList.contains('is-enabled')).toBe(true)
    expect(container.querySelectorAll('.shortcut-row')).toHaveLength(4)
    expect(container.querySelector('.shortcut-row--text')).not.toBeNull()
    expect(container.querySelector('.shortcut-row--image')).not.toBeNull()
    expect(container.querySelector('.shortcut-row--topic')).not.toBeNull()
    expect(container.querySelector('.shortcut-row--undo')).not.toBeNull()

    act(() => container?.querySelector<HTMLButtonElement>('.preferences button')?.click())
    expect(onOpenPreferences).toHaveBeenCalledOnce()
  })

  it('shows a non-intrusive accessible update badge only after detection', () => {
    const onOpenUpdate = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <Inspector
          activeDocument={null}
          onCheckUpdate={vi.fn()}
          onOpenDonation={vi.fn()}
          onOpenPreferences={vi.fn()}
          onOpenUpdate={onOpenUpdate}
          preferences={preferences}
          shortcuts={preferences.shortcuts}
          shortcutsEnabled
          status="Salvo"
          updateStatus="available"
          updateVersion="0.6.0"
        />,
      )
    })

    const control = container.querySelector<HTMLButtonElement>('.update-control')
    expect(control?.textContent).toContain('Atualização 0.6.0 disponível')
    expect(control?.querySelector('.update-status-dot')).not.toBeNull()
    act(() => control?.click())
    expect(onOpenUpdate).toHaveBeenCalledOnce()
  })
})
