// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ShortcutRecorder } from './ShortcutRecorder'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
})

function renderRecorder(value: string | null = null) {
  const onChange = vi.fn()
  container = window.document.createElement('div')
  window.document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  act(() => {
    root.render(<ShortcutRecorder label="Segundo atalho" value={value} allowClear onChange={onChange} />)
  })
  return { onChange, button: container.querySelector<HTMLButtonElement>('.shortcut-recorder-button')! }
}

describe('ShortcutRecorder', () => {
  it('records a keyboard combination in a stable format', () => {
    const { button, onChange } = renderRecorder()

    act(() => button.click())
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'KeyA',
        key: 'a',
        ctrlKey: true,
      }))
    })

    expect(onChange).toHaveBeenCalledWith('Ctrl + A')
  })

  it('captures Alt plus Q instead of letting the current global action change the binding', () => {
    const { button, onChange } = renderRecorder()

    act(() => button.click())
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        code: 'KeyQ',
        key: 'q',
        altKey: true,
      }))
    })

    expect(onChange).toHaveBeenCalledWith('Alt + Q')
    expect(onChange).not.toHaveBeenCalledWith('Ctrl + C')
  })

  it('records the mouse wheel as an alternative binding', () => {
    const { button, onChange } = renderRecorder()

    act(() => button.click())
    act(() => {
      button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 1 }))
    })

    expect(onChange).toHaveBeenCalledWith('Mouse: Middle')
  })
})
