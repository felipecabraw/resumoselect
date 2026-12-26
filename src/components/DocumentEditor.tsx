import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  ArrowsMerge,
  BookOpen,
  CaretLeft,
  CaretRight,
  DotsSixVertical,
  Eraser,
  HighlighterCircle,
  Image as ImageIcon,
  MagnifyingGlass,
  Palette,
  PencilSimple,
  Scan,
  Sparkle,
  TextB,
  TextItalic,
  TextT,
  Trash,
} from '@phosphor-icons/react'
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

import type { CaptureBlock, SummaryDocument, TopicContentItem } from '../types'
import { cropImageDataUrl, type CropRect } from '../lib/imageCrop'
import {
  getTextAppearance,
  plainTextToRichHtml,
  richTextToPlainText,
  sanitizeRichTextHtml,
  type TextFormat,
} from '../lib/textFormatting'

type Props = {
  document: SummaryDocument | null
  onUpdateBlock: (id: string, content: string, html?: string) => void
  onFormatBlock: (id: string, format: TextFormat) => void
  onDeleteBlock: (id: string) => void
  onMergeBlocks: (ids: string[]) => boolean
  onMergeWithPrevious?: (id: string) => boolean
  onMergeTopicItemWithPrevious?: (blockId: string, itemId: string) => boolean
  onEditorUndo?: () => void
  onEditorRedo?: () => void
  canEditorUndo?: boolean
  canEditorRedo?: boolean
  onMoveBlock: (id: string, direction: -1 | 1) => void
  onUpdateTopicItem: (blockId: string, itemId: string, content: string, html?: string) => void
  onDeleteTopicItem: (blockId: string, itemId: string) => void
  onMoveTopicItem: (blockId: string, itemId: string, direction: -1 | 1) => void
  readOnly: boolean
  onSelectItem: (blockId: string, itemId?: string) => void
  onMoveBlockToIndex: (blockId: string, targetIndex: number) => void
  onMoveTopicItemToIndex: (blockId: string, itemId: string, targetIndex: number) => void
  onFormatTopicItem: (blockId: string, itemId: string, format: TextFormat) => void
  onUpdateImage: (blockId: string, itemId: string | undefined, patch: { src?: string; width?: number; height?: number; caption?: string; displayScale?: number; rotation?: 0 | 90 | 180 | 270 }) => void
  onRecognizeImage: (blockId: string, itemId: string | undefined, src: string) => void
  onCreateDocument: () => void
  onCreateGuidedSample?: () => void
  onCaptureText: () => void
  onCaptureImage: () => void
  onCreateTopic: () => void
}

function selectContentEditableRange(element: HTMLElement, start: number, end: number) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = 0
  let startSet = false
  let node = walker.nextNode()

  while (node) {
    const nextOffset = offset + (node.textContent?.length ?? 0)
    if (!startSet && start <= nextOffset) {
      range.setStart(node, Math.max(0, start - offset))
      startSet = true
    }
    if (startSet && end <= nextOffset) {
      range.setEnd(node, Math.max(0, end - offset))
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      return
    }
    offset = nextOffset
    node = walker.nextNode()
  }
}

export function DocumentEditor({
  document,
  onUpdateBlock,
  onDeleteBlock,
  onMergeBlocks,
  onMergeWithPrevious,
  onMergeTopicItemWithPrevious,
  onEditorUndo,
  onEditorRedo,
  canEditorUndo = false,
  canEditorRedo = false,
  onMoveBlock,
  onUpdateTopicItem,
  onDeleteTopicItem,
  onMoveTopicItem,
  readOnly,
  onSelectItem,
  onCreateDocument,
  onCreateGuidedSample,
  onCaptureText,
  onCaptureImage,
  onCreateTopic,
  onMoveBlockToIndex,
  onMoveTopicItemToIndex,
  onUpdateImage,
  onRecognizeImage,
}: Props) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const lastContentSignatureRef = useRef('')
  const lastDocumentIdRef = useRef<string | null>(null)
  const [search, setSearch] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const [isReviewMode, setIsReviewMode] = useState(false)
  const [mergeSelectionState, setMergeSelectionState] = useState<{ documentId: string | null; blockIds: string[] }>({
    documentId: null,
    blockIds: [],
  })
  const mergeSelection = useMemo(
    () =>
      mergeSelectionState.documentId === (document?.id ?? null)
        ? mergeSelectionState.blockIds
        : [],
    [document?.id, mergeSelectionState.blockIds, mergeSelectionState.documentId],
  )

  const mergeSelectionRef = useRef(mergeSelection)
  useEffect(() => {
    mergeSelectionRef.current = mergeSelection
  }, [mergeSelection])

  const handleMergeSelection = useCallback(
    (blockId: string) => {
      if (!document) return
      const activeIds = mergeSelectionRef.current
      if (activeIds.includes(blockId)) {
        if (activeIds.length >= 2 && onMergeBlocks(activeIds)) {
          setMergeSelectionState({ documentId: document.id, blockIds: [] })
        } else if (activeIds.length === 1) {
          setMergeSelectionState({ documentId: document.id, blockIds: [] })
        }
        return
      }
      setMergeSelectionState((current) => ({
        documentId: document.id,
        blockIds: [
          ...(current.documentId === document.id ? current.blockIds : []),
          blockId,
        ],
      }))
    },
    [document, onMergeBlocks],
  )

  const navigateMatch = useCallback((direction: -1 | 1 = 1) => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    if (!query || !scrollContainerRef.current) return
    const matches = [...scrollContainerRef.current.querySelectorAll<HTMLTextAreaElement | HTMLElement>('textarea, [contenteditable="true"]')].flatMap((element) => {
      const indexes: number[] = []
      let offset = 0
      const source = element instanceof HTMLTextAreaElement ? element.value : element.textContent ?? ''
      const value = source.toLocaleLowerCase('pt-BR')
      while ((offset = value.indexOf(query, offset)) >= 0) { indexes.push(offset); offset += Math.max(1, query.length) }
      return indexes.map((start) => ({ element, start }))
    })
    if (!matches.length) return
    const next = (matchIndex + direction + matches.length) % matches.length
    setMatchIndex(next)
    const match = matches[next]
    match.element.focus()
    if (match.element instanceof HTMLTextAreaElement) match.element.setSelectionRange(match.start, match.start + query.length)
    else selectContentEditableRange(match.element, match.start, match.start + query.length)
    match.element.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [matchIndex, search])

  const scrollToLatestBlock = useCallback(() => {
    requestAnimationFrame(() => {
      scrollContainerRef.current?.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: 'smooth',
      })
    })
  }, [])

  useEffect(() => {
    const blockCount = document?.blocks.length ?? 0
    const contentSignature =
      document?.blocks
        .map((block) => `${block.id}:${block.kind === 'text' ? (block.items ?? []).length : 0}`)
        .join('|') ?? ''
    const documentChanged = Boolean(document?.id && lastDocumentIdRef.current !== document.id)
    const contentWasAdded =
      contentSignature !== lastContentSignatureRef.current &&
      contentSignature.length >= lastContentSignatureRef.current.length
    lastContentSignatureRef.current = contentSignature
    lastDocumentIdRef.current = document?.id ?? null

    if (!document || blockCount === 0 || (!contentWasAdded && !documentChanged)) return
    if (documentChanged) {
      scrollContainerRef.current?.scrollTo({ top: 0 })
      return
    }
    scrollToLatestBlock()
  }, [document?.id, document?.blocks, document, scrollToLatestBlock])

  if (!document) {
    return (
      <main className="empty-state">
        <div>
          <h1>Crie um documento para começar</h1>
          <p>Seus resumos ficam somente neste computador. Comece com um documento e transforme a próxima leitura em material de revisão.</p>
          <ol className="empty-onboarding-steps" aria-label="Primeiros passos">
            <li><span>1</span><div><strong>Crie o documento</strong><small>Comece em branco ou escolha um modelo.</small></div></li>
            <li><span>2</span><div><strong>Capture o que importa</strong><small>Use Alt + A para texto ou Alt + S para uma área da tela.</small></div></li>
            <li><span>3</span><div><strong>Exporte quando estiver pronto</strong><small>Revise e salve seu material em DOCX ou PDF.</small></div></li>
          </ol>
          <div className="empty-onboarding-actions">
            <button className="onboarding-primary" onClick={onCreateDocument}>Criar meu primeiro resumo</button>
            {onCreateGuidedSample && (
              <button
                type="button"
                className="onboarding-secondary"
                onClick={onCreateGuidedSample}
              >
                <Sparkle aria-hidden="true" size={15} weight="duotone" />
                Testar com resumo guiado (15s)
              </button>
            )}
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="workspace">
      <section className={`paper ${isReviewMode ? 'is-review-mode' : ''}`} aria-label="Prévia do documento">
        <header className="paper-header">
          <div><p>{isReviewMode ? 'Modo revisão · Leitura limpa' : 'Resumo em andamento'}</p><h1>{document.title}</h1></div>
          <div className="paper-header-tools">
            <button
              type="button"
              className={`review-mode-toggle ${isReviewMode ? 'is-active' : ''}`}
              aria-pressed={isReviewMode}
              title={isReviewMode ? 'Voltar ao modo de edição' : 'Ativar modo revisão (leitura limpa)'}
              onClick={() => setIsReviewMode((current) => !current)}
            >
              {isReviewMode ? (
                <>
                  <PencilSimple aria-hidden="true" size={14} weight="bold" />
                  Editar
                </>
              ) : (
                <>
                  <BookOpen aria-hidden="true" size={14} weight="duotone" />
                  Modo revisão
                </>
              )}
            </button>
            <div className="document-search">
              <MagnifyingGlass aria-hidden="true" size={15} weight="bold" />
              <input aria-label="Localizar no documento" placeholder="Localizar" value={search} onChange={(event) => { setSearch(event.target.value); setMatchIndex(-1) }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); navigateMatch(event.shiftKey ? -1 : 1) } }} />
              <button onClick={() => navigateMatch(-1)} aria-label="Ocorrência anterior"><CaretLeft aria-hidden="true" size={15} weight="bold" /></button>
              <button onClick={() => navigateMatch(1)} aria-label="Próxima ocorrência"><CaretRight aria-hidden="true" size={15} weight="bold" /></button>
            </div>
          </div>
        </header>

        <div className="paper-scroll" aria-label="Conteúdo do resumo" ref={scrollContainerRef}>
          <fieldset className="block-list" disabled={readOnly || isReviewMode}>
            {document.blocks.length === 0 ? (
              <div className="paper-empty">
                <TextT aria-hidden="true" size={34} weight="duotone" />
                <div><strong>Seu resumo está pronto para receber conteúdo</strong><p>Abra um tópico para organizar a sequência ou capture diretamente um texto ou uma imagem.</p></div>
                <div className="empty-actions">
                  <button onClick={onCreateTopic}>Criar tópico</button>
                  <button onClick={onCaptureText}>Capturar texto</button>
                  <button onClick={onCaptureImage}>Capturar imagem</button>
                </div>
                <small>Atalhos globais funcionam mesmo quando você estiver em outro aplicativo.</small>
              </div>
            ) : (
              document.blocks.map((block, index) => {
                const topicNumber =
                  block.kind === 'text' && block.isTopic
                    ? document.blocks.slice(0, index + 1).filter((candidate) => candidate.kind === 'text' && candidate.isTopic).length
                    : undefined
                const previousBlock = document.blocks[index - 1]
                const canMergeWithPrevious = block.kind === 'text'
                  && !block.isTopic
                  && previousBlock?.kind === 'text'
                  && !previousBlock.isTopic

                return (
                  <CaptureBlockView
                    block={block}
                    readOnly={readOnly || isReviewMode}
                    index={index}
                    isFirst={index === 0}
                    isLast={index === document.blocks.length - 1}
                    key={block.id}
                    onDeleteBlock={onDeleteBlock}
                    onMergeWithPrevious={onMergeWithPrevious}
                    onMergeTopicItemWithPrevious={onMergeTopicItemWithPrevious}
                    canMergeWithPrevious={canMergeWithPrevious}
                    onEditorUndo={onEditorUndo}
                    onEditorRedo={onEditorRedo}
                    canEditorUndo={canEditorUndo}
                    canEditorRedo={canEditorRedo}
                    onImageLoad={scrollToLatestBlock}
                    mergeSelected={mergeSelection.includes(block.id)}
                    mergeSelectionCount={mergeSelection.length}
                    onMergeSelection={handleMergeSelection}
                    onMoveBlock={onMoveBlock}
                    onUpdateBlock={onUpdateBlock}
                    onUpdateTopicItem={onUpdateTopicItem}
                    onDeleteTopicItem={onDeleteTopicItem}
                    onMoveTopicItem={onMoveTopicItem}
                    onMoveBlockToIndex={onMoveBlockToIndex}
                    onMoveTopicItemToIndex={onMoveTopicItemToIndex}
                    onUpdateImage={onUpdateImage}
                    onRecognizeImage={onRecognizeImage}
                    topicNumber={topicNumber}
                    onSelectItem={onSelectItem}
                  />
                )
              })
            )}
          </fieldset>
        </div>
      </section>
    </main>
  )
}
type BlockProps = {
  block: CaptureBlock
  readOnly: boolean
  index: number
  isFirst: boolean
  isLast: boolean
  onUpdateBlock: (id: string, content: string, html?: string) => void
  onDeleteBlock: (id: string) => void
  onImageLoad: () => void
  onMergeSelection: (id: string) => void
  mergeSelected: boolean
  mergeSelectionCount: number
  onMergeWithPrevious?: (id: string) => boolean
  onMergeTopicItemWithPrevious?: (blockId: string, itemId: string) => boolean
  canMergeWithPrevious: boolean
  onEditorUndo?: () => void
  onEditorRedo?: () => void
  canEditorUndo: boolean
  canEditorRedo: boolean
  onMoveBlock: (id: string, direction: -1 | 1) => void
  onUpdateTopicItem: (blockId: string, itemId: string, content: string, html?: string) => void
  onDeleteTopicItem: (blockId: string, itemId: string) => void
  onMoveTopicItem: (blockId: string, itemId: string, direction: -1 | 1) => void
  topicNumber?: number
  onSelectItem: (blockId: string, itemId?: string) => void
  onMoveBlockToIndex: (blockId: string, targetIndex: number) => void
  onMoveTopicItemToIndex: (blockId: string, itemId: string, targetIndex: number) => void
  onUpdateImage: (blockId: string, itemId: string | undefined, patch: { src?: string; width?: number; height?: number; caption?: string; displayScale?: number; rotation?: 0 | 90 | 180 | 270 }) => void
  onRecognizeImage: (blockId: string, itemId: string | undefined, src: string) => void
}

const CaptureBlockView = memo(function CaptureBlockView({
  block,
  readOnly,
  index,
  isFirst,
  isLast,
  onUpdateBlock,
  onDeleteBlock,
  onImageLoad,
  onMergeSelection,
  mergeSelected,
  mergeSelectionCount,
  onMergeWithPrevious,
  onMergeTopicItemWithPrevious,
  canMergeWithPrevious,
  onEditorUndo,
  onEditorRedo,
  canEditorUndo,
  canEditorRedo,
  onMoveBlock,
  onUpdateTopicItem,
  onDeleteTopicItem,
  onMoveTopicItem,
  topicNumber,
  onSelectItem,
  onMoveBlockToIndex,
  onMoveTopicItemToIndex,
  onUpdateImage,
  onRecognizeImage,
}: BlockProps) {
  return (
    <article
      className={`capture-block${mergeSelected ? ' merge-selected' : ''}`}
      draggable
      tabIndex={0}
      aria-label={`Bloco ${index + 1}. Use Alt mais seta para reordenar.`}
      onDragStart={(event) => event.dataTransfer.setData('application/x-resumoselect-block', block.id)}
      onDragOver={(event) => { if (event.dataTransfer.types.includes('application/x-resumoselect-block')) event.preventDefault() }}
      onDrop={(event) => { const id = event.dataTransfer.getData('application/x-resumoselect-block'); if (id) onMoveBlockToIndex(id, index) }}
      onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.altKey && event.key === 'ArrowUp') { onMoveBlock(block.id, -1); event.preventDefault() } else if (event.altKey && event.key === 'ArrowDown') { onMoveBlock(block.id, 1); event.preventDefault() } }}
      onFocusCapture={() => onSelectItem(block.id)}
      onMouseDown={() => onSelectItem(block.id)}
    >
      <div className="block-tools">
        <DotsSixVertical aria-hidden="true" size={16} weight="bold" />
        <span>{String(index + 1).padStart(2, '0')}</span>
        <button disabled={isFirst} onClick={() => onMoveBlock(block.id, -1)} title="Mover para cima" aria-label="Mover bloco para cima">
          <ArrowUp aria-hidden="true" size={15} weight="bold" />
        </button>
        <button disabled={isLast} onClick={() => onMoveBlock(block.id, 1)} title="Mover para baixo" aria-label="Mover bloco para baixo">
          <ArrowDown aria-hidden="true" size={15} weight="bold" />
        </button>
        <button className="block-delete" onClick={() => onDeleteBlock(block.id)} title="Remover bloco" aria-label="Remover bloco">
          <Trash aria-hidden="true" size={15} weight="bold" />
        </button>
      </div>

      {block.kind === 'text' && block.isTopic ? (
        <div className={`topic-editor-block topic-tone-${topicTone(topicNumber ?? index + 1)}`}>
          <div className="topic-heading">
            <span>{topicNumber ?? index + 1})</span>
            <AutoTextarea
              ariaLabel="Texto do tópico"
              className="text-block topic-title-text"
              value={block.content}
              onChange={(value) => onUpdateBlock(block.id, value)}
              style={{ ...getTextAppearance(block.html), fontWeight: 700 }}
              onUndo={onEditorUndo}
              onRedo={onEditorRedo}
            />
          </div>
          {(block.items ?? []).length === 0 ? (
            <p className="topic-empty">Copie trechos com Alt + A para adicionar itens neste tópico.</p>
          ) : (
            <ul className="topic-item-list">
              {(block.items ?? []).map((item, itemIndex) => {
                const previousItem = block.items?.[itemIndex - 1]
                const canMergeTopicItem = item.kind === 'text' && previousItem?.kind === 'text'
                return (
                  <li
                    className={`topic-item topic-item-tone-${itemIndex % 2 === 0 ? 'a' : 'b'}${item.kind === 'image' ? ' topic-content-image' : ''}`}
                    draggable
                    tabIndex={0}
                    key={item.id}
                    onDragStart={(event) => { event.stopPropagation(); event.dataTransfer.setData('application/x-resumoselect-topic-item', JSON.stringify({ blockId: block.id, itemId: item.id })) }}
                    onDragOver={(event) => { if (event.dataTransfer.types.includes('application/x-resumoselect-topic-item')) event.preventDefault() }}
                    onDrop={(event) => { event.stopPropagation(); const raw = event.dataTransfer.getData('application/x-resumoselect-topic-item'); if (!raw) return; const source = JSON.parse(raw) as { blockId: string; itemId: string }; if (source.blockId === block.id) onMoveTopicItemToIndex(block.id, source.itemId, itemIndex) }}
                    onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.altKey && event.key === 'ArrowUp') { onMoveTopicItem(block.id, item.id, -1); event.preventDefault() } else if (event.altKey && event.key === 'ArrowDown') { onMoveTopicItem(block.id, item.id, 1); event.preventDefault() } }}
                    onMouseDown={(event) => { event.stopPropagation(); onSelectItem(block.id, item.id) }}
                  >
                    <div className="topic-item-actions">
                      <button disabled={itemIndex === 0} onClick={() => onMoveTopicItem(block.id, item.id, -1)} title="Mover para cima" aria-label="Mover item para cima"><ArrowUp aria-hidden="true" size={13} weight="bold" /></button>
                      <button disabled={itemIndex === (block.items?.length ?? 0) - 1} onClick={() => onMoveTopicItem(block.id, item.id, 1)} title="Mover para baixo" aria-label="Mover item para baixo"><ArrowDown aria-hidden="true" size={13} weight="bold" /></button>
                    </div>
                    {item.kind === 'text' ? (
                      <div className="topic-rich-editor">
                        <RichTextComposer
                          compact
                          readOnly={readOnly}
                          ariaLabel="Trecho capturado"
                          className="text-block topic-item-text"
                          value={item.content}
                          html={item.html}
                          onChange={(value, html) => onUpdateTopicItem(block.id, item.id, value, html)}
                          onUndo={onEditorUndo}
                          onRedo={onEditorRedo}
                          onKeyDown={(event) => {
                            if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'm' && canMergeTopicItem && onMergeTopicItemWithPrevious) {
                              event.preventDefault()
                              onMergeTopicItemWithPrevious(block.id, item.id)
                            }
                          }}
                          toolbarActions={(
                            <>
                              <span className="editor-toolbar-divider" aria-hidden="true" />
                              <button className="editor-history-action" disabled={!canEditorUndo} onClick={onEditorUndo} title="Desfazer edição (Ctrl + Z)" aria-label="Desfazer edição"><ArrowCounterClockwise aria-hidden="true" size={13} weight="bold" /></button>
                              <button className="editor-history-action" disabled={!canEditorRedo} onClick={onEditorRedo} title="Refazer edição (Ctrl + Y)" aria-label="Refazer edição"><ArrowClockwise aria-hidden="true" size={13} weight="bold" /></button>
                              <button className="merge-above-action" disabled={!canMergeTopicItem || !onMergeTopicItemWithPrevious} onClick={() => onMergeTopicItemWithPrevious?.(block.id, item.id)} title="Mesclar este trecho com o texto acima (Ctrl + Shift + M)" aria-label="Mesclar cópia com o texto acima"><ArrowsMerge aria-hidden="true" size={13} weight="bold" /><span>Mesclar acima</span></button>
                            </>
                          )}
                        />
                      </div>
                    ) : (
                      <ImageEditor blockId={block.id} itemId={item.id} image={item} onImageLoad={onImageLoad} onUpdate={onUpdateImage} onRecognize={onRecognizeImage} />
                    )}
                    <button className="topic-item-delete" onClick={() => onDeleteTopicItem(block.id, item.id)} title="Remover item" aria-label="Remover item do tópico">
                      <Trash aria-hidden="true" size={14} weight="bold" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ) : block.kind === 'text' ? (
        <div className={`text-editor-block copy-tone-${index % 2 === 0 ? 'a' : 'b'}`}>
          <RichTextComposer
            readOnly={readOnly}
            ariaLabel="Texto capturado"
            className="text-block"
            value={block.content}
            html={block.html}
            onChange={(value, html) => onUpdateBlock(block.id, value, html)}
            onUndo={onEditorUndo}
            onRedo={onEditorRedo}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'm' && canMergeWithPrevious) {
                event.preventDefault()
                onMergeWithPrevious?.(block.id)
              }
            }}
            toolbarActions={(
              <>
                <span className="editor-toolbar-divider" aria-hidden="true" />
                <button className="editor-history-action" disabled={!canEditorUndo} onClick={onEditorUndo} title="Desfazer edição (Ctrl + Z)" aria-label="Desfazer edição">
                  <ArrowCounterClockwise aria-hidden="true" size={14} weight="bold" />
                </button>
                <button className="editor-history-action" disabled={!canEditorRedo} onClick={onEditorRedo} title="Refazer edição (Ctrl + Y)" aria-label="Refazer edição">
                  <ArrowClockwise aria-hidden="true" size={14} weight="bold" />
                </button>
                <span className="editor-toolbar-spacer" aria-hidden="true" />
                <div className="merge-actions" role="group" aria-label="Organizar blocos">
                  <span className="merge-actions-label">Organizar</span>
                  <button className="merge-above-action" disabled={!canMergeWithPrevious || !onMergeWithPrevious} onClick={() => onMergeWithPrevious?.(block.id)} title="Mesclar este bloco com o texto acima (Ctrl + Shift + M)" aria-label="Mesclar cópia com o texto acima">
                    <ArrowsMerge aria-hidden="true" size={14} weight="bold" />
                    <span>Mesclar acima</span>
                  </button>
                  <button
                    className="merge-selection-action"
                    aria-pressed={mergeSelected}
                    onClick={() => onMergeSelection(block.id)}
                    title={
                      mergeSelected
                        ? mergeSelectionCount >= 2
                          ? `Mesclar os ${mergeSelectionCount} blocos selecionados`
                          : 'Cancelar seleção'
                        : 'Adicionar este bloco à seleção para mesclar'
                    }
                  >
                    <ArrowsMerge aria-hidden="true" size={14} weight="bold" />
                    <span className="merge-selection-label">
                      {mergeSelected
                        ? mergeSelectionCount >= 2
                          ? `Mesclar ${mergeSelectionCount} blocos`
                          : 'Selecionado'
                        : 'Selecionar blocos'}
                    </span>
                    {mergeSelectionCount > 1 && <span className="merge-count">{mergeSelectionCount}</span>}
                  </button>
                </div>
              </>
            )}
          />
        </div>
      ) : (
        <ImageEditor blockId={block.id} image={block} onImageLoad={onImageLoad} onUpdate={onUpdateImage} onRecognize={onRecognizeImage} />
      )}
    </article>
  )
})

function topicTone(topicNumber: number) {
  return ((topicNumber - 1) % 4) + 1
}

type ImageContent = Extract<CaptureBlock, { kind: 'image' }> | Extract<TopicContentItem, { kind: 'image' }>

function ImageEditor({ blockId, itemId, image, onImageLoad, onUpdate, onRecognize }: {
  blockId: string
  itemId?: string
  image: ImageContent
  onImageLoad: () => void
  onUpdate: (blockId: string, itemId: string | undefined, patch: { src?: string; width?: number; height?: number; caption?: string; displayScale?: number; rotation?: 0 | 90 | 180 | 270 }) => void
  onRecognize: (blockId: string, itemId: string | undefined, src: string) => void
}) {
  const rotation = image.rotation ?? 0
  const [cropOpen, setCropOpen] = useState(false)
  return (
    <figure className="image-block nested-image" style={{ width: `${image.displayScale ?? 100}%` }}>
      <div className="image-toolbar">
        <label>Tamanho <input aria-label="Tamanho da imagem" type="range" min="25" max="100" step="5" value={image.displayScale ?? 100} onChange={(event) => onUpdate(blockId, itemId, { displayScale: Number(event.target.value) })} /></label>
        <button onClick={() => onUpdate(blockId, itemId, { rotation: ((rotation + 90) % 360) as 0 | 90 | 180 | 270 })}><ArrowClockwise aria-hidden="true" size={14} weight="duotone" /> Girar</button>
        <button onClick={() => onRecognize(blockId, itemId, image.src)}><Scan aria-hidden="true" size={14} weight="duotone" /> Extrair texto</button>
        <button onClick={() => setCropOpen(true)}>Recortar</button>
      </div>
      <div className="rotated-image-frame"><img alt={image.caption || 'Captura adicionada ao resumo'} src={image.src} onLoad={onImageLoad} style={{ transform: `rotate(${rotation}deg)` }} /></div>
      <figcaption><ImageIcon aria-hidden="true" size={14} weight="duotone" /><input aria-label="Legenda da imagem" placeholder={`${image.width} × ${image.height}px · adicionar legenda`} value={image.caption ?? ''} onChange={(event) => onUpdate(blockId, itemId, { caption: event.target.value })} /></figcaption>
      {cropOpen && <CropImageDialog image={image} onClose={() => setCropOpen(false)} onApply={(result) => { onUpdate(blockId, itemId, { src: result.dataUrl, width: result.width, height: result.height, rotation: 0 }); setCropOpen(false) }} />}
    </figure>
  )
}

function CropImageDialog({ image, onClose, onApply }: { image: ImageContent; onClose: () => void; onApply: (result: { dataUrl: string; width: number; height: number }) => void }) {
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, width: image.width, height: image.height })
  const [error, setError] = useState('')
  const [processing, setProcessing] = useState(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const onCloseRef = useRef(onClose)
  const processingRef = useRef(processing)

  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => { processingRef.current = processing }, [processing])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLInputElement>('input')?.focus())
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !processingRef.current) onCloseRef.current()
      if (event.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('input:not(:disabled), button:not(:disabled)')]
      const first = items[0], last = items.at(-1)
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault() }
      if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown); previous?.focus() }
  }, [])

  const update = (field: keyof CropRect, value: string) => {
    setError('')
    setCrop((current) => ({ ...current, [field]: Number(value) }))
  }
  const suggestCenter = () => {
    const width = Math.max(1, Math.round(image.width * .8))
    const height = Math.max(1, Math.round(image.height * .8))
    setCrop({ x: Math.floor((image.width - width) / 2), y: Math.floor((image.height - height) / 2), width, height })
    setError('Sugestão central aplicada. Revise os valores e a prévia.')
  }
  const confirm = async () => {
    setProcessing(true)
    setError('Processando recorte…')
    try {
      onApply(await cropImageDataUrl(image.src, crop))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível recortar a imagem.')
      setProcessing(false)
    }
  }
  const previewValid = Number.isInteger(crop.x) && Number.isInteger(crop.y) && Number.isInteger(crop.width) && Number.isInteger(crop.height) && crop.x >= 0 && crop.y >= 0 && crop.width > 0 && crop.height > 0 && crop.x + crop.width <= image.width && crop.y + crop.height <= image.height
  return (
    <div className="dialog-layer" role="presentation" onMouseDown={() => { if (!processing) onClose() }}>
      <div ref={dialogRef} className="app-dialog crop-dialog" role="dialog" aria-modal="true" aria-labelledby="crop-title" aria-describedby="crop-description" onMouseDown={(event) => event.stopPropagation()} onDragStart={(event) => event.preventDefault()}>
        <div className="dialog-header"><div><span className="dialog-kicker">Imagem local</span><h2 id="crop-title">Recortar imagem</h2></div><button className="icon-button" aria-label="Fechar" disabled={processing} onClick={onClose}>×</button></div>
        <p className="dialog-copy" id="crop-description">Informe a área em pixels da imagem original ({image.width} × {image.height}). O recorte substituirá a imagem somente após sua confirmação.</p>
        <div className="crop-layout">
          <div className="crop-fields">
            {([['x', 'X'], ['y', 'Y'], ['width', 'Largura'], ['height', 'Altura']] as const).map(([field, label]) => <label key={field}><span>{label}</span><input type="number" min={field === 'x' || field === 'y' ? 0 : 1} max={field === 'x' || field === 'width' ? image.width : image.height} step={1} value={crop[field]} onChange={(event) => update(field, event.target.value)} /></label>)}
            <button className="secondary-button" disabled={processing} onClick={suggestCenter}>Sugestão central (80%)</button>
          </div>
          <div><span className="crop-preview-label">Prévia aproximada</span>{previewValid ? <div className="crop-preview" style={{ aspectRatio: `${crop.width}/${crop.height}` }}><img alt="Prévia da área de recorte" src={image.src} style={{ width: `${image.width / crop.width * 100}%`, transform: `translate(-${crop.x / image.width * 100}%, -${crop.y / image.height * 100}%)` }} /></div> : <div className="crop-preview invalid">A área informada ultrapassa a imagem.</div>}</div>
        </div>
        {error && <p className={processing ? 'crop-feedback processing' : 'crop-feedback'} role="status" aria-live="polite">{error}</p>}
        <div className="dialog-actions"><button className="secondary-button" disabled={processing} onClick={onClose}>Cancelar</button><button className="confirm-button" disabled={processing || !previewValid} onClick={() => { void confirm() }}>{processing ? 'Processando…' : 'Confirmar recorte'}</button></div>
      </div>
    </div>
  )
}

type SelectionFormatState = {
  hasSelection: boolean
  bold: boolean
  italic: boolean
  color?: string
  highlight?: string
}

type RichTextCommand = 'bold' | 'italic' | 'color' | 'highlight' | 'clear'

type RichTextEditorHandle = {
  apply: (command: RichTextCommand, value?: string) => boolean
  preserveSelection: () => void
}

const emptySelectionFormat: SelectionFormatState = {
  hasSelection: false,
  bold: false,
  italic: false,
}

function selectionNodeElement(node: Node | null) {
  if (!node) return null
  return node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
}

function readableSelectionColor(value: string) {
  return value && value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent' ? value : undefined
}

function fallbackFormatRange(range: Range, command: RichTextCommand, value?: string) {
  const fragment = range.extractContents()

  if (command === 'clear') {
    fragment.querySelectorAll?.('b, strong, i, em, span').forEach((element) => element.replaceWith(...element.childNodes))
    range.insertNode(fragment)
    return
  }

  const wrapper = command === 'bold'
    ? document.createElement('strong')
    : command === 'italic'
      ? document.createElement('em')
      : document.createElement('span')

  if (command === 'color') wrapper.style.color = value || '#25302E'
  if (command === 'highlight' && value) wrapper.style.backgroundColor = value
  wrapper.append(fragment)
  range.insertNode(wrapper)
  range.selectNodeContents(wrapper)
}

const RichTextEditor = forwardRef<RichTextEditorHandle, {
  value: string
  html?: string
  className: string
  ariaLabel: string
  onChange: (value: string, html: string) => void
  onSelectionChange: (state: SelectionFormatState) => void
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void
  onUndo?: () => void
  onRedo?: () => void
  readOnly: boolean
}>(function RichTextEditor({ value, html, className, ariaLabel, onChange, onSelectionChange, onKeyDown, onUndo, onRedo, readOnly }, forwardedRef) {
  const editorRef = useRef<HTMLDivElement | null>(null)
  const savedRangeRef = useRef<Range | null>(null)
  const lastEmittedHtmlRef = useRef('')
  const normalizedHtml = sanitizeRichTextHtml(html ?? plainTextToRichHtml(value))

  const emitChange = useCallback(() => {
    const editor = editorRef.current
    if (!editor) return
    const nextHtml = sanitizeRichTextHtml(editor.innerHTML)
    lastEmittedHtmlRef.current = nextHtml
    onChange(richTextToPlainText(nextHtml), nextHtml)
  }, [onChange])

  const captureSelection = useCallback(() => {
    const editor = editorRef.current
    const selection = window.getSelection()
    if (!editor || !selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    const startElement = selectionNodeElement(range.startContainer)
    const endElement = selectionNodeElement(range.endContainer)
    if (!startElement || !endElement || !editor.contains(startElement) || !editor.contains(endElement)) return

    if (range.collapsed) {
      savedRangeRef.current = null
      onSelectionChange(emptySelectionFormat)
      return
    }

    savedRangeRef.current = range.cloneRange()
    const style = window.getComputedStyle(startElement)
    const queryState = (command: string) => {
      try { return document.queryCommandState?.(command) ?? false } catch { return false }
    }
    onSelectionChange({
      hasSelection: true,
      bold: queryState('bold') || /^(?:bold|[6-9]00)$/i.test(style.fontWeight),
      italic: queryState('italic') || style.fontStyle === 'italic',
      color: readableSelectionColor(style.color),
      highlight: readableSelectionColor(style.backgroundColor),
    })
  }, [onSelectionChange])

  const restoreSelection = useCallback(() => {
    const range = savedRangeRef.current
    if (!range || range.collapsed || !editorRef.current) return null
    const selection = window.getSelection()
    if (!selection) return null
    selection.removeAllRanges()
    selection.addRange(range)
    return range
  }, [])

  const apply = useCallback((command: RichTextCommand, value?: string) => {
    const editor = editorRef.current
    const range = restoreSelection()
    if (!editor || !range) return false
    editor.focus({ preventScroll: true })

    const exec = typeof document.execCommand === 'function' ? document.execCommand.bind(document) : null
    if (exec) {
      exec('styleWithCSS', false, 'true')
      if (command === 'bold' || command === 'italic') exec(command, false)
      else if (command === 'color') exec('foreColor', false, value || '#25302E')
      else if (command === 'highlight') exec('hiliteColor', false, value || 'transparent')
      else exec('removeFormat', false)
    } else {
      fallbackFormatRange(range, command, value)
    }

    emitChange()
    captureSelection()
    return true
  }, [captureSelection, emitChange, restoreSelection])

  useImperativeHandle(forwardedRef, () => ({ apply, preserveSelection: captureSelection }), [apply, captureSelection])

  useLayoutEffect(() => {
    const editor = editorRef.current
    if (!editor || editor.innerHTML === normalizedHtml || normalizedHtml === lastEmittedHtmlRef.current) return
    editor.innerHTML = normalizedHtml
  }, [normalizedHtml])

  useEffect(() => {
    document.addEventListener('selectionchange', captureSelection)
    return () => document.removeEventListener('selectionchange', captureSelection)
  }, [captureSelection])

  return (
    <div
      ref={editorRef}
      className={`${className} rich-text-editor`}
      role="textbox"
      aria-label={ariaLabel}
      aria-multiline="true"
      contentEditable={!readOnly}
      aria-readonly={readOnly}
      suppressContentEditableWarning
      spellCheck={!readOnly}
      onInput={emitChange}
      onMouseUp={captureSelection}
      onKeyUp={captureSelection}
      onFocus={captureSelection}
      onPaste={(event) => {
        event.preventDefault()
        const text = event.clipboardData.getData('text/plain')
        const exec = typeof document.execCommand === 'function' ? document.execCommand.bind(document) : null
        if (exec) exec('insertText', false, text)
        else {
          const selection = window.getSelection()
          if (selection?.rangeCount) {
            const range = selection.getRangeAt(0)
            range.deleteContents()
            range.insertNode(document.createTextNode(text))
          }
        }
        emitChange()
      }}
      onKeyDown={(event) => {
        const modifier = event.ctrlKey || event.metaKey
        const key = event.key.toLowerCase()
        if (modifier && key === 'z' && !event.shiftKey && onUndo) {
          event.preventDefault()
          onUndo()
          return
        }
        if (modifier && (key === 'y' || (key === 'z' && event.shiftKey)) && onRedo) {
          event.preventDefault()
          onRedo()
          return
        }
        if (modifier && (key === 'b' || key === 'i')) {
          captureSelection()
          event.preventDefault()
          apply(key === 'b' ? 'bold' : 'italic')
          return
        }
        onKeyDown?.(event)
      }}
    />
  )
})

function RichTextComposer({
  value,
  html,
  className,
  ariaLabel,
  onChange,
  onKeyDown,
  onUndo,
  onRedo,
  toolbarActions,
  compact = false,
  readOnly,
}: {
  value: string
  html?: string
  className: string
  ariaLabel: string
  onChange: (value: string, html: string) => void
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void
  onUndo?: () => void
  onRedo?: () => void
  toolbarActions?: ReactNode
  compact?: boolean
  readOnly: boolean
}) {
  const editorRef = useRef<RichTextEditorHandle | null>(null)
  const [selectionFormat, setSelectionFormat] = useState<SelectionFormatState>(emptySelectionFormat)
  const [openColorMenu, setOpenColorMenu] = useState<'text' | 'highlight' | null>(null)
  const selectionRequiredTitle = selectionFormat.hasSelection ? undefined : 'Selecione um trecho do texto para formatar'
  const preserveSelection = (event: React.MouseEvent) => {
    event.preventDefault()
    editorRef.current?.preserveSelection()
  }

  return (
    <>
      <div className={compact ? 'mini-format-toolbar' : 'inline-editor-toolbar'} aria-label="Ferramentas do texto">
        {!compact && <span className={`format-selection-label${selectionFormat.hasSelection ? ' is-ready' : ''}`}>{selectionFormat.hasSelection ? 'Trecho selecionado' : 'Selecione um trecho'}</span>}
        <button disabled={!selectionFormat.hasSelection} aria-pressed={selectionFormat.bold} onMouseDown={preserveSelection} onClick={() => editorRef.current?.apply('bold')} aria-label="Aplicar negrito à seleção" title={selectionRequiredTitle ?? 'Negrito (Ctrl + B)'}><TextB aria-hidden="true" size={compact ? 13 : 14} weight="bold" /></button>
        <button disabled={!selectionFormat.hasSelection} aria-pressed={selectionFormat.italic} onMouseDown={preserveSelection} onClick={() => editorRef.current?.apply('italic')} aria-label="Aplicar itálico à seleção" title={selectionRequiredTitle ?? 'Itálico (Ctrl + I)'}><TextItalic aria-hidden="true" size={compact ? 13 : 14} weight="bold" /></button>
        <TextColorMenu compact={compact} disabled={!selectionFormat.hasSelection} currentColor={selectionFormat.color} open={openColorMenu === 'text'} onOpenChange={(open) => setOpenColorMenu(open ? 'text' : null)} onPreserveSelection={() => editorRef.current?.preserveSelection()} onSelect={(color) => editorRef.current?.apply('color', color)} />
        <HighlightColorMenu compact={compact} disabled={!selectionFormat.hasSelection} currentColor={selectionFormat.highlight} open={openColorMenu === 'highlight'} onOpenChange={(open) => setOpenColorMenu(open ? 'highlight' : null)} onPreserveSelection={() => editorRef.current?.preserveSelection()} onSelect={(color) => editorRef.current?.apply('highlight', color)} />
        <button disabled={!selectionFormat.hasSelection} onMouseDown={preserveSelection} onClick={() => editorRef.current?.apply('clear')} aria-label="Limpar formatação da seleção" title={selectionRequiredTitle ?? 'Limpar formatação da seleção'}><Eraser aria-hidden="true" size={compact ? 13 : 14} weight="duotone" /></button>
        {toolbarActions}
      </div>
      <RichTextEditor
        ref={editorRef}
        value={value}
        html={html}
        className={className}
        ariaLabel={ariaLabel}
        onChange={onChange}
        onSelectionChange={setSelectionFormat}
        onKeyDown={onKeyDown}
        onUndo={onUndo}
        onRedo={onRedo}
        readOnly={readOnly}
      />
    </>
  )
}

function AutoTextarea({
  value,
  onChange,
  className,
  ariaLabel,
  style,
  onKeyDown,
  onUndo,
  onRedo,
}: {
  value: string
  onChange: (value: string) => void
  className: string
  ariaLabel: string
  style?: CSSProperties
  onKeyDown?: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onUndo?: () => void
  onRedo?: () => void
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.max(element.scrollHeight, 56)}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      className={className}
      value={value}
      style={style}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        const modifier = event.ctrlKey || event.metaKey
        const key = event.key.toLowerCase()
        if (modifier && key === 'z' && !event.shiftKey && onUndo) {
          event.preventDefault()
          onUndo()
          return
        }
        if (modifier && (key === 'y' || (key === 'z' && event.shiftKey)) && onRedo) {
          event.preventDefault()
          onRedo()
          return
        }
        onKeyDown?.(event)
      }}
    />
  )
}

const TEXT_COLORS = [
  { value: '', label: 'Automática' },
  { value: '#25302E', label: 'Grafite' },
  { value: '#0B6E62', label: 'Verde' },
  { value: '#2459B3', label: 'Azul' },
  { value: '#6D3FA0', label: 'Roxo' },
  { value: '#9A5B00', label: 'Âmbar' },
  { value: '#A13029', label: 'Vermelho' },
] as const

const HIGHLIGHT_COLORS = [
  { value: '', label: 'Sem marca-texto' },
  { value: '#FFF2A8', label: 'Amarelo' },
  { value: '#CFEBDD', label: 'Menta' },
  { value: '#D7E8FF', label: 'Azul claro' },
  { value: '#FADADD', label: 'Rosa' },
  { value: '#E8DDF8', label: 'Lavanda' },
] as const

type ColorMenuProps = {
  currentColor?: string
  onSelect: (color: string) => void
  onPreserveSelection: () => void
  compact?: boolean
  disabled?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}

function TextColorMenu(props: ColorMenuProps) {
  return <FormattingColorMenu {...props} kind="text" colors={TEXT_COLORS} />
}

function HighlightColorMenu(props: ColorMenuProps) {
  return <FormattingColorMenu {...props} kind="highlight" colors={HIGHLIGHT_COLORS} />
}

function FormattingColorMenu({ currentColor, onSelect, onPreserveSelection, compact = false, disabled = false, open, onOpenChange, kind, colors }: ColorMenuProps & {
  kind: 'text' | 'highlight'
  colors: ReadonlyArray<{ value: string; label: string }>
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const isHighlight = kind === 'highlight'
  const menuLabel = isHighlight ? 'Cores do marca-texto' : 'Cores do texto'
  const triggerLabel = isHighlight ? 'Escolher cor do marca-texto' : 'Escolher cor do texto'
  const isOpen = open && !disabled

  useEffect(() => {
    if (!isOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) onOpenChange(false)
    }
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeWithEscape)
    return () => {
      window.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('keydown', closeWithEscape)
    }
  }, [isOpen, onOpenChange])

  return (
    <div className={`text-color-control${isHighlight ? ' highlight-color-control' : ''}${compact ? ' compact' : ''}${isOpen ? ' is-open' : ''}`} ref={containerRef}>
      <button
        type="button"
        className={`text-color-trigger${isHighlight ? ' highlight-color-trigger' : ''}`}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        disabled={disabled}
        title={disabled ? 'Selecione um trecho do texto para formatar' : isHighlight ? 'Marca-texto' : 'Cor do texto'}
        onMouseDown={(event) => {
          event.preventDefault()
          onPreserveSelection()
        }}
        onClick={() => onOpenChange(!isOpen)}
      >
        {isHighlight ? <HighlighterCircle size={compact ? 13 : 14} weight="duotone" /> : <Palette size={compact ? 13 : 14} />}
        <span className="current-color-mark" style={{ background: currentColor || 'linear-gradient(135deg, #25302e 0 48%, #f5f7f6 48% 52%, #ffffff 52%)' }} />
      </button>
      {isOpen && (
        <div className="text-color-popover" role="menu" aria-label={menuLabel}>
          <div className="text-color-grid">
            {colors.map((color) => (
              <button
                key={color.label}
                type="button"
                className={((!currentColor && !color.value) || currentColor?.toLowerCase() === color.value.toLowerCase()) ? 'selected' : ''}
                role="menuitemradio"
                aria-checked={(!currentColor && !color.value) || currentColor?.toLowerCase() === color.value.toLowerCase()}
                aria-label={isHighlight ? `Aplicar marca-texto ${color.label}` : `Aplicar cor ${color.label}`}
                title={color.label}
                onMouseDown={(event) => {
                  event.preventDefault()
                  onPreserveSelection()
                }}
                onClick={() => {
                  onSelect(color.value)
                  onOpenChange(false)
                }}
              >
                <span className={color.value ? 'color-swatch' : 'color-swatch automatic'} style={color.value ? { background: color.value } : undefined} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
