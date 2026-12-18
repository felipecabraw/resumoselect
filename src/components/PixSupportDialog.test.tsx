// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PIX_KEY, PIX_SUPPORT_HEADING } from '../lib/pixSupport'
import { PixSupportDialog } from './PixSupportDialog'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement | null = null
let previousShow: PropertyDescriptor | undefined
let previousClose: PropertyDescriptor | undefined

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount()
    })
    root = null
  }
  container?.remove()
  container = null
  if (previousShow) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', previousShow)
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  if (previousClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', previousClose)
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})

describe('PixSupportDialog', () => {
  it('displays the official Pix QR code, key, and copies the key on click', async () => {
    previousShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
    previousClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '')
      },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open')
      },
    })

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => {
      root?.render(<PixSupportDialog open onClose={vi.fn()} />)
    })

    expect(container.textContent).toContain(PIX_SUPPORT_HEADING)
    expect(container.textContent).toContain(PIX_KEY)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/pix-qrcode.png')

    const copyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Copiar chave Pix'),
    )
    expect(copyBtn).toBeTruthy()

    await act(async () => {
      copyBtn?.click()
    })
    expect(writeText).toHaveBeenCalledWith(PIX_KEY)
  })
})
