// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SummaryDocument } from '../types'
import { DocumentEditor } from './DocumentEditor'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(window.HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() })

const document: SummaryDocument = {
  id: 'document-1',
  title: 'Documento de teste',
  createdAt: '2026-07-21T00:00:00.000Z',
  updatedAt: '2026-07-21T00:00:00.000Z',
  blocks: [{
    id: 'block-1',
    kind: 'text',
    content: 'Texto editável',
    createdAt: '2026-07-21T00:00:00.000Z',
  }],
}

let container: HTMLDivElement | null = null

afterEach(() => {
  container?.remove()
  container = null
})

describe('DocumentEditor keyboard deletion', () => {
  it('keeps Delete inside the editor and removes a block only through the trash button', () => {
    const onDeleteBlock = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={document}
          onUpdateBlock={vi.fn()}
          onFormatBlock={vi.fn()}
          onDeleteBlock={onDeleteBlock}
          onMergeBlocks={vi.fn(() => true)}
          onMoveBlock={vi.fn()}
          onUpdateTopicItem={vi.fn()}
          onDeleteTopicItem={vi.fn()}
          onMoveTopicItem={vi.fn()}
          readOnly={false}
          onSelectItem={vi.fn()}
          onMoveBlockToIndex={vi.fn()}
          onMoveTopicItemToIndex={vi.fn()}
          onFormatTopicItem={vi.fn()}
          onUpdateImage={vi.fn()}
          onRecognizeImage={vi.fn()}
          onCreateDocument={vi.fn()}
          onCaptureText={vi.fn()}
          onCaptureImage={vi.fn()}
          onCreateTopic={vi.fn()}
        />,
      )
    })

    const textarea = container.querySelector('textarea[aria-label="Texto capturado"]')
    expect(textarea).not.toBeNull()
    act(() => textarea?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    expect(onDeleteBlock).not.toHaveBeenCalled()

    const trashButton = container.querySelector<HTMLButtonElement>('button[aria-label="Remover bloco"]')
    expect(trashButton).not.toBeNull()
    act(() => trashButton?.click())
    expect(onDeleteBlock).toHaveBeenCalledOnce()

    act(() => root.unmount())
  })

  it('uses the internal color palette without opening the native WebView color picker', () => {
    const onFormatBlock = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={document}
          onUpdateBlock={vi.fn()}
          onFormatBlock={onFormatBlock}
          onDeleteBlock={vi.fn()}
          onMergeBlocks={vi.fn(() => true)}
          onMoveBlock={vi.fn()}
          onUpdateTopicItem={vi.fn()}
          onDeleteTopicItem={vi.fn()}
          onMoveTopicItem={vi.fn()}
          readOnly={false}
          onSelectItem={vi.fn()}
          onMoveBlockToIndex={vi.fn()}
          onMoveTopicItemToIndex={vi.fn()}
          onFormatTopicItem={vi.fn()}
          onUpdateImage={vi.fn()}
          onRecognizeImage={vi.fn()}
          onCreateDocument={vi.fn()}
          onCaptureText={vi.fn()}
          onCaptureImage={vi.fn()}
          onCreateTopic={vi.fn()}
        />,
      )
    })

    expect(container.querySelector('input[type="color"]')).toBeNull()
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Escolher cor do texto"]')
    act(() => trigger?.click())
    expect(container.querySelector('[role="menu"][aria-label="Cores do texto"]')).not.toBeNull()

    const blue = container.querySelector<HTMLButtonElement>('button[aria-label="Aplicar cor Azul"]')
    act(() => blue?.click())
    expect(onFormatBlock).toHaveBeenCalledWith('block-1', { color: '#2459B3' })
    expect(container.querySelector('[role="menu"][aria-label="Cores do texto"]')).toBeNull()

    act(() => root.unmount())
  })

  it('lets the user select consecutive text blocks and merge them from the existing toolbar', () => {
    const onMergeBlocks = vi.fn(() => true)
    const documentWithTwoBlocks: SummaryDocument = {
      ...document,
      blocks: [
        document.blocks[0],
        {
          id: 'block-2',
          kind: 'text',
          content: 'Segundo texto',
          createdAt: '2026-07-21T00:01:00.000Z',
        },
      ],
    }
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={documentWithTwoBlocks}
          onUpdateBlock={vi.fn()}
          onFormatBlock={vi.fn()}
          onDeleteBlock={vi.fn()}
          onMergeBlocks={onMergeBlocks}
          onMoveBlock={vi.fn()}
          onUpdateTopicItem={vi.fn()}
          onDeleteTopicItem={vi.fn()}
          onMoveTopicItem={vi.fn()}
          readOnly={false}
          onSelectItem={vi.fn()}
          onMoveBlockToIndex={vi.fn()}
          onMoveTopicItemToIndex={vi.fn()}
          onFormatTopicItem={vi.fn()}
          onUpdateImage={vi.fn()}
          onRecognizeImage={vi.fn()}
          onCreateDocument={vi.fn()}
          onCaptureText={vi.fn()}
          onCaptureImage={vi.fn()}
          onCreateTopic={vi.fn()}
        />,
      )
    })

    let mergeButtons = [...container.querySelectorAll<HTMLButtonElement>('button')]
      .filter((button) => button.textContent?.includes('Mesclar seleção'))
    expect(mergeButtons).toHaveLength(2)
    act(() => mergeButtons[0].click())
    expect(container.querySelectorAll('.capture-block.merge-selected')).toHaveLength(1)

    mergeButtons = [...container.querySelectorAll<HTMLButtonElement>('button')]
      .filter((button) => button.textContent?.includes('Mesclar seleção'))
    act(() => mergeButtons[0].click())
    expect(container.querySelectorAll('.capture-block.merge-selected')).toHaveLength(2)

    mergeButtons = [...container.querySelectorAll<HTMLButtonElement>('button')]
      .filter((button) => button.textContent?.includes('Mesclar seleção'))
    act(() => mergeButtons[0].click())
    expect(onMergeBlocks).toHaveBeenCalledWith(['block-1', 'block-2'])

    act(() => root.unmount())
  })
})
