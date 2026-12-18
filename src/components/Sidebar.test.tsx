// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { Sidebar } from './Sidebar'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
describe('library selection', () => {
  it('selects multiple documents and submits one batch after confirmation', async () => {
    // jsdom does not implement the native dialog focus/top-layer APIs.
    const previousShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
    const previousClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') } })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') } })
    const container = document.createElement('div'); document.body.append(container)
    const root = createRoot(container), onChange = vi.fn().mockResolvedValue(undefined)
    const documents = ['one', 'two'].map((id) => ({ id, title: id, createdAt: '2026-12-09', updatedAt: '2026-12-09', blocks: [] }))
    try {
      await act(async () => root.render(<Sidebar documents={documents} folders={[]} activeId="one" readOnly={false} onCreate={vi.fn()} onOpen={vi.fn()} onTrash={vi.fn()} onChange={onChange} onRename={vi.fn()} onSelect={vi.fn()} onCheckUpdate={vi.fn()} onOpenUpdate={vi.fn()} updateStatus="idle" updateVersion={null} />))
      const click = async (button: HTMLElement) => { await act(async () => button.click()) }
      await click([...container.querySelectorAll('button')].find((button) => button.textContent === 'Selecionar')!)
      await click(container.querySelector('[aria-label="Selecionar one"]')!)
      await click(container.querySelector('[aria-label="Selecionar two"]')!)
      expect(container.textContent).toContain('2 selecionado(s)')
      await click(container.querySelector('.library-selection .delete-button')!)
      expect(onChange).not.toHaveBeenCalled()
      const form = container.querySelector('dialog form')!
      await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
      expect(onChange).toHaveBeenCalledExactlyOnceWith({ type: 'trash', ids: ['one', 'two'] })
    } finally {
      await act(async () => root.unmount()); container.remove()
      if (previousShow) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', previousShow); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
      if (previousClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', previousClose); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
    }
  })
})
