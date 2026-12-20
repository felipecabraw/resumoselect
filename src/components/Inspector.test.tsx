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
    alternatives: {
      text: 'Mouse: Middle',
      image: null,
      topic: null,
      undo: null,
    },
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
          onOpenPreferences={onOpenPreferences}
          preferences={preferences}
          shortcuts={preferences.shortcuts}
          shortcutsEnabled
          status="Salvo"
        />,
      )
    })

    expect(container.textContent).toContain('Atalhos ativos')
    expect(container.querySelector('.shortcut-list')?.classList.contains('is-enabled')).toBe(true)
    expect(container.querySelectorAll('.shortcut-row')).toHaveLength(5)
    expect(container.querySelector('.shortcut-row--text')).not.toBeNull()
    expect(container.querySelector('.shortcut-row--mouse')).not.toBeNull()
    expect(container.textContent).toContain('Clique da rodinha')
    expect(container.querySelector('.shortcut-row--image')).not.toBeNull()
    expect(container.querySelector('.shortcut-row--topic')).not.toBeNull()
    expect(container.querySelector('.shortcut-row--undo')).not.toBeNull()

    act(() => container?.querySelector<HTMLButtonElement>('.preferences button')?.click())
    expect(onOpenPreferences).toHaveBeenCalledOnce()
  })

  it('keeps update controls out of the document inspector', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <Inspector
          activeDocument={null}
          onOpenPreferences={vi.fn()}
          preferences={preferences}
          shortcuts={preferences.shortcuts}
          shortcutsEnabled
          status="Salvo"
        />,
      )
    })

    expect(container.querySelector('.update-control')).toBeNull()
    expect(container.textContent).not.toContain('Verificar atualizações')
  })

  it('displays the succinct bug report and support ticket actions', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <Inspector
          activeDocument={null}
          onOpenPreferences={vi.fn()}
          preferences={preferences}
          shortcuts={preferences.shortcuts}
          shortcutsEnabled
          status="Salvo"
        />,
      )
    })

    const supportCard = container.querySelector('.inspector-support-card')
    expect(supportCard).not.toBeNull()
    expect(supportCard?.textContent).toContain('Encontrou bugs? Entre em contato com o suporte e abra um ticket.')
    expect(supportCard?.textContent).toContain('Abrir ticket')
    expect(supportCard?.textContent).toContain('Suporte')
  })
})
