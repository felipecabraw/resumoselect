// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Toolbar } from './Toolbar'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null

afterEach(() => {
  container?.remove()
  container = null
})

describe('Toolbar', () => {
  it('keeps capture and export actions in separate responsive groups', () => {
    container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <Toolbar
          activeDocument={{ id: 'document-1', title: 'Documento', createdAt: '2026-08-20T00:00:00.000Z', updatedAt: '2026-08-20T00:00:00.000Z', blocks: [] }}
          shortcutsEnabled
          shortcuts={{
            text: 'Alt+T',
            image: 'Alt+I',
            topic: 'Alt+O',
            undo: 'Ctrl+Z',
            alternatives: { text: null, image: null, topic: null, undo: null },
          }}
          onToggleShortcuts={vi.fn()}
          onCaptureText={vi.fn()}
          onCaptureImage={vi.fn()}
          onCreateTopic={vi.fn()}
          onUndo={vi.fn()}
          onExportDocx={vi.fn()}
          onExportPdf={vi.fn()}
          onFinish={vi.fn()}
          readOnly={false}
          canExport
          isExporting={false}
          saveState="saved"
        />,
      )
    })

    expect(container.querySelector('[aria-label="Ações de captura"]')?.querySelectorAll('button')).toHaveLength(5)
    expect(container.querySelector('[aria-label="Ações de exportação"]')?.querySelectorAll('button')).toHaveLength(3)
    const finishButton = container.querySelector('[aria-label="Ações de exportação"] button.primary-action')
    expect(finishButton?.textContent).toContain('Finalizar')
    expect(finishButton?.classList.contains('toolbar-action--finish')).toBe(true)
    expect(container.querySelector('.toolbar-actions')?.classList.contains('toolbar-actions--inline')).toBe(true)

    act(() => root.unmount())
  })
})
