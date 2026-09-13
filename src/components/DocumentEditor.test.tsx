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

function selectEditorText(editor: HTMLElement, start: number, end: number) {
  const textNode = editor.querySelector('p')?.firstChild ?? editor.firstChild
  if (!textNode) throw new Error('Editor sem texto para selecionar')
  const range = window.document.createRange()
  range.setStart(textNode, start)
  range.setEnd(textNode, end)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  window.document.dispatchEvent(new Event('selectionchange'))
}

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

    const editor = container.querySelector('[contenteditable="true"][aria-label="Texto capturado"]')
    expect(editor).not.toBeNull()
    act(() => editor?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    expect(onDeleteBlock).not.toHaveBeenCalled()

    const trashButton = container.querySelector<HTMLButtonElement>('button[aria-label="Remover bloco"]')
    expect(trashButton).not.toBeNull()
    act(() => trashButton?.click())
    expect(onDeleteBlock).toHaveBeenCalledOnce()

    act(() => root.unmount())
  })

  it('uses the internal color palette without opening the native WebView color picker', () => {
    const onUpdateBlock = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={document}
          onUpdateBlock={onUpdateBlock}
          onFormatBlock={vi.fn()}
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
    const editor = container.querySelector<HTMLElement>('[contenteditable="true"][aria-label="Texto capturado"]')
    expect(editor).not.toBeNull()
    act(() => selectEditorText(editor!, 0, 5))
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Escolher cor do texto"]')
    expect(trigger?.disabled).toBe(false)
    act(() => trigger?.click())
    const colorMenu = container.querySelector('[role="menu"][aria-label="Cores do texto"]')
    expect(colorMenu).not.toBeNull()
    expect(colorMenu?.querySelectorAll('.color-swatch')).toHaveLength(7)
    expect(colorMenu?.textContent).toBe('')

    const blue = container.querySelector<HTMLButtonElement>('button[aria-label="Aplicar cor Azul"]')
    act(() => blue?.click())
    expect(onUpdateBlock).toHaveBeenCalledWith(
      'block-1',
      'Texto editável',
      expect.stringMatching(/<span style="color: rgb\(36, 89, 179\);">Texto<\/span> editável/),
    )
    expect(container.querySelector('[role="menu"][aria-label="Cores do texto"]')).toBeNull()

    act(() => root.unmount())
  })

  it('applies emphasis only to the text selected with the mouse', () => {
    const onFormatBlock = vi.fn()
    const onUpdateBlock = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={document}
          onUpdateBlock={onUpdateBlock}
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

    const editor = container.querySelector<HTMLElement>('[contenteditable="true"][aria-label="Texto capturado"]')
    expect(editor).not.toBeNull()
    act(() => selectEditorText(editor!, 0, 5))
    const italic = container.querySelector<HTMLButtonElement>('button[aria-label="Aplicar itálico à seleção"]')
    expect(italic?.disabled).toBe(false)
    act(() => italic?.click())

    expect(onUpdateBlock).toHaveBeenCalledWith('block-1', 'Texto editável', '<p><em>Texto</em> editável</p>')
    expect(onFormatBlock).not.toHaveBeenCalled()

    act(() => root.unmount())
  })

  it('offers a color palette for the selected-text marker', () => {
    const onUpdateBlock = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={document}
          onUpdateBlock={onUpdateBlock}
          onFormatBlock={vi.fn()}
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

    const editor = container.querySelector<HTMLElement>('[contenteditable="true"][aria-label="Texto capturado"]')
    act(() => selectEditorText(editor!, 6, 14))
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Escolher cor do marca-texto"]')
    act(() => trigger?.click())
    expect(container.querySelector('[role="menu"][aria-label="Cores do marca-texto"]')).not.toBeNull()

    const textColorTrigger = container.querySelector<HTMLButtonElement>('button[aria-label="Escolher cor do texto"]')
    act(() => textColorTrigger?.click())
    expect(container.querySelector('[role="menu"][aria-label="Cores do marca-texto"]')).toBeNull()
    expect(container.querySelector('[role="menu"][aria-label="Cores do texto"]')).not.toBeNull()

    act(() => trigger?.click())

    const yellow = container.querySelector<HTMLButtonElement>('button[aria-label="Aplicar marca-texto Amarelo"]')
    act(() => yellow?.click())
    expect(onUpdateBlock).toHaveBeenCalledWith(
      'block-1',
      'Texto editável',
      expect.stringContaining('<span style="background-color: rgb(255, 242, 168);">editável</span>'),
    )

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

    let mergeButtons = [...container.querySelectorAll<HTMLButtonElement>('.merge-selection-action')]
    expect(mergeButtons).toHaveLength(2)
    act(() => mergeButtons[0].click())
    expect(container.querySelectorAll('.capture-block.merge-selected')).toHaveLength(1)

    mergeButtons = [...container.querySelectorAll<HTMLButtonElement>('.merge-selection-action')]
    act(() => mergeButtons[1].click())
    expect(container.querySelectorAll('.capture-block.merge-selected')).toHaveLength(2)

    mergeButtons = [...container.querySelectorAll<HTMLButtonElement>('.merge-selection-action')]
    act(() => mergeButtons[0].click())
    expect(onMergeBlocks).toHaveBeenCalledWith(['block-1', 'block-2'])

    act(() => root.unmount())
  })

  it('offers a direct shortcut to merge a copied block with the text above', () => {
    const onMergeWithPrevious = vi.fn(() => true)
    const documentWithTwoBlocks: SummaryDocument = {
      ...document,
      blocks: [
        document.blocks[0],
        { id: 'block-2', kind: 'text', content: 'Segundo texto', createdAt: '2026-07-21T00:01:00.000Z' },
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
          onMergeBlocks={vi.fn(() => true)}
          onMergeWithPrevious={onMergeWithPrevious}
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

    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button[aria-label="Mesclar cópia com o texto acima"]')]
    expect(buttons).toHaveLength(2)
    expect(buttons[0].disabled).toBe(true)
    act(() => buttons[1].click())
    expect(onMergeWithPrevious).toHaveBeenCalledWith('block-2')

    act(() => root.unmount())
  })

  it('offers the same merge shortcut for copied text inside a topic', () => {
    const onMergeTopicItemWithPrevious = vi.fn(() => true)
    const topicDocument: SummaryDocument = {
      ...document,
      blocks: [{
        id: 'topic-1',
        kind: 'text',
        content: 'Tópico',
        isTopic: true,
        items: [
          { id: 'item-1', kind: 'text', content: 'Texto acima', createdAt: '2026-07-21T00:01:00.000Z' },
          { id: 'item-2', kind: 'text', content: 'Cópia atual', createdAt: '2026-07-21T00:02:00.000Z' },
        ],
        createdAt: '2026-07-21T00:00:00.000Z',
      }],
    }
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <DocumentEditor
          document={topicDocument}
          onUpdateBlock={vi.fn()}
          onFormatBlock={vi.fn()}
          onDeleteBlock={vi.fn()}
          onMergeBlocks={vi.fn(() => true)}
          onMergeTopicItemWithPrevious={onMergeTopicItemWithPrevious}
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

    const buttons = [...container.querySelectorAll<HTMLButtonElement>('.topic-rich-editor .merge-above-action')]
    expect(buttons).toHaveLength(2)
    expect(buttons[0].disabled).toBe(true)
    act(() => buttons[1].click())
    expect(onMergeTopicItemWithPrevious).toHaveBeenCalledWith('topic-1', 'item-2')

    act(() => root.unmount())
  })
})
