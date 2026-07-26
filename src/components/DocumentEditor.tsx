import {
  ArrowDown,
  ArrowUp,
  Bold,
  Italic,
  GripVertical,
  Image as ImageIcon,
  Merge,
  Palette,
  RotateCw,
  ScanText,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Type,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

import type { CaptureBlock, SummaryDocument, TopicContentItem } from '../types'
import { cropImageDataUrl, type CropRect } from '../lib/imageCrop'
import { getTextAppearance, type TextFormat } from '../lib/textFormatting'

type Props = {
  document: SummaryDocument | null
  onUpdateBlock: (id: string, content: string) => void
  onFormatBlock: (id: string, format: TextFormat) => void
  onDeleteBlock: (id: string) => void
  onMergeBlocks: (ids: string[]) => boolean
  onMoveBlock: (id: string, direction: -1 | 1) => void
  onUpdateTopicItem: (blockId: string, itemId: string, content: string) => void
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
  onCaptureText: () => void
  onCaptureImage: () => void
  onCreateTopic: () => void
}

export function DocumentEditor({
  document,
  onUpdateBlock,
  onFormatBlock,
  onDeleteBlock,
  onMergeBlocks,
  onMoveBlock,
  onUpdateTopicItem,
  onDeleteTopicItem,
  onMoveTopicItem,
  readOnly,
  onSelectItem,
  onCreateDocument,
  onCaptureText,
  onCaptureImage,
  onCreateTopic,
  onMoveBlockToIndex,
  onMoveTopicItemToIndex,
  onFormatTopicItem,
  onUpdateImage,
  onRecognizeImage,
}: Props) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const lastContentSignatureRef = useRef('')
  const lastDocumentIdRef = useRef<string | null>(null)
  const [search, setSearch] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const [mergeSelectionState, setMergeSelectionState] = useState<{ documentId: string | null; blockIds: string[] }>({
    documentId: null,
    blockIds: [],
  })
  const mergeSelection =
    mergeSelectionState.documentId === (document?.id ?? null)
      ? mergeSelectionState.blockIds
      : []

  const navigateMatch = useCallback((direction: -1 | 1 = 1) => {
    const query = search.trim().toLocaleLowerCase('pt-BR')
    if (!query || !scrollContainerRef.current) return
    const matches = [...scrollContainerRef.current.querySelectorAll<HTMLTextAreaElement>('textarea')].flatMap((element) => {
      const indexes: number[] = []
      let offset = 0
      const value = element.value.toLocaleLowerCase('pt-BR')
      while ((offset = value.indexOf(query, offset)) >= 0) { indexes.push(offset); offset += Math.max(1, query.length) }
      return indexes.map((start) => ({ element, start }))
    })
    if (!matches.length) return
    const next = (matchIndex + direction + matches.length) % matches.length
    setMatchIndex(next)
    const match = matches[next]
    match.element.focus()
    match.element.setSelectionRange(match.start, match.start + query.length)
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
          <p>Seus resumos ficam somente neste computador. Comece com um documento e capture o conteúdo sem interromper seu estudo.</p>
          <button className="onboarding-primary" onClick={onCreateDocument}>Criar meu primeiro resumo</button>
        </div>
      </main>
    )
  }

  return (
    <main className="workspace">
      <section className="paper" aria-label="Prévia do documento">
        <header className="paper-header">
          <div><p>Resumo em andamento</p><h1>{document.title}</h1></div>
          <div className="document-search">
            <Search size={15} />
            <input aria-label="Localizar no documento" placeholder="Localizar" value={search} onChange={(event) => { setSearch(event.target.value); setMatchIndex(-1) }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); navigateMatch(event.shiftKey ? -1 : 1) } }} />
            <button onClick={() => navigateMatch(-1)} aria-label="Ocorrência anterior"><ChevronLeft size={15} /></button>
            <button onClick={() => navigateMatch(1)} aria-label="Próxima ocorrência"><ChevronRight size={15} /></button>
          </div>
        </header>

        <div className="paper-scroll" aria-label="Conteúdo do resumo" ref={scrollContainerRef}>
          <fieldset className="block-list" disabled={readOnly}>
            {document.blocks.length === 0 ? (
              <div className="paper-empty">
                <Type size={34} />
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

                return (
                  <CaptureBlockView
                    block={block}
                    index={index}
                    isFirst={index === 0}
                    isLast={index === document.blocks.length - 1}
                    key={block.id}
                    onDeleteBlock={onDeleteBlock}
                    onFormatBlock={onFormatBlock}
                    onImageLoad={scrollToLatestBlock}
                    mergeSelected={mergeSelection.includes(block.id)}
                    mergeSelectionCount={mergeSelection.length}
                    onMergeSelection={(blockId) => {
                      if (mergeSelection.includes(blockId)) {
                        if (mergeSelection.length >= 2 && onMergeBlocks(mergeSelection)) {
                          setMergeSelectionState({ documentId: document.id, blockIds: [] })
                        } else if (mergeSelection.length === 1) {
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
                    }}
                    onMoveBlock={onMoveBlock}
                    onUpdateBlock={onUpdateBlock}
                    onUpdateTopicItem={onUpdateTopicItem}
                    onDeleteTopicItem={onDeleteTopicItem}
                    onMoveTopicItem={onMoveTopicItem}
                    onMoveBlockToIndex={onMoveBlockToIndex}
                    onMoveTopicItemToIndex={onMoveTopicItemToIndex}
                    onFormatTopicItem={onFormatTopicItem}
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
  index: number
  isFirst: boolean
  isLast: boolean
  onUpdateBlock: (id: string, content: string) => void
  onFormatBlock: (id: string, format: { bold?: boolean; italic?: boolean; color?: string }) => void
  onDeleteBlock: (id: string) => void
  onImageLoad: () => void
  onMergeSelection: (id: string) => void
  mergeSelected: boolean
  mergeSelectionCount: number
  onMoveBlock: (id: string, direction: -1 | 1) => void
  onUpdateTopicItem: (blockId: string, itemId: string, content: string) => void
  onDeleteTopicItem: (blockId: string, itemId: string) => void
  onMoveTopicItem: (blockId: string, itemId: string, direction: -1 | 1) => void
  topicNumber?: number
  onSelectItem: (blockId: string, itemId?: string) => void
  onMoveBlockToIndex: (blockId: string, targetIndex: number) => void
  onMoveTopicItemToIndex: (blockId: string, itemId: string, targetIndex: number) => void
  onFormatTopicItem: (blockId: string, itemId: string, format: { bold?: boolean; italic?: boolean; color?: string }) => void
  onUpdateImage: (blockId: string, itemId: string | undefined, patch: { src?: string; width?: number; height?: number; caption?: string; displayScale?: number; rotation?: 0 | 90 | 180 | 270 }) => void
  onRecognizeImage: (blockId: string, itemId: string | undefined, src: string) => void
}

function CaptureBlockView({
  block,
  index,
  isFirst,
  isLast,
  onUpdateBlock,
  onFormatBlock,
  onDeleteBlock,
  onImageLoad,
  onMergeSelection,
  mergeSelected,
  mergeSelectionCount,
  onMoveBlock,
  onUpdateTopicItem,
  onDeleteTopicItem,
  onMoveTopicItem,
  topicNumber,
  onSelectItem,
  onMoveBlockToIndex,
  onMoveTopicItemToIndex,
  onFormatTopicItem,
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
        <GripVertical size={16} />
        <span>{String(index + 1).padStart(2, '0')}</span>
        <button disabled={isFirst} onClick={() => onMoveBlock(block.id, -1)} title="Mover para cima" aria-label="Mover bloco para cima">
          <ArrowUp size={15} />
        </button>
        <button disabled={isLast} onClick={() => onMoveBlock(block.id, 1)} title="Mover para baixo" aria-label="Mover bloco para baixo">
          <ArrowDown size={15} />
        </button>
        <button className="block-delete" onClick={() => onDeleteBlock(block.id)} title="Remover bloco" aria-label="Remover bloco">
          <Trash2 size={15} />
        </button>
      </div>

      {block.kind === 'text' && block.isTopic ? (
        <div className="topic-editor-block">
          <div className="topic-heading">
            <span>{topicNumber ?? index + 1})</span>
            <AutoTextarea
              ariaLabel="Texto do tópico"
              className="text-block topic-title-text"
              value={block.content}
              onChange={(value) => onUpdateBlock(block.id, value)}
              style={{ ...getTextAppearance(block.html), fontWeight: 700 }}
            />
          </div>
          {(block.items ?? []).length === 0 ? (
            <p className="topic-empty">Copie trechos com Alt + A para adicionar itens neste tópico.</p>
          ) : (
            <ul className="topic-item-list">
              {(block.items ?? []).map((item, itemIndex) => (
                <li
                  className={item.kind === 'image' ? 'topic-content-image' : ''}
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
                    <button disabled={itemIndex === 0} onClick={() => onMoveTopicItem(block.id, item.id, -1)} title="Mover para cima" aria-label="Mover item para cima"><ArrowUp size={13} /></button>
                    <button disabled={itemIndex === (block.items?.length ?? 0) - 1} onClick={() => onMoveTopicItem(block.id, item.id, 1)} title="Mover para baixo" aria-label="Mover item para baixo"><ArrowDown size={13} /></button>
                  </div>
                  {item.kind === 'text' ? (
                    <div className="topic-rich-editor">
                      <div className="mini-format-toolbar"><button onClick={() => onFormatTopicItem(block.id, item.id, { bold: true })} aria-label="Negrito"><Bold size={13} /></button><button onClick={() => onFormatTopicItem(block.id, item.id, { italic: true })} aria-label="Itálico"><Italic size={13} /></button><TextColorMenu compact currentColor={getTextAppearance(item.html).color} onSelect={(color) => onFormatTopicItem(block.id, item.id, { color })} /></div>
                      <AutoTextarea ariaLabel="Trecho capturado" className="text-block topic-item-text" value={item.content} onChange={(value) => onUpdateTopicItem(block.id, item.id, value)} style={getTextAppearance(item.html)} />
                    </div>
                  ) : (
                    <ImageEditor blockId={block.id} itemId={item.id} image={item} onImageLoad={onImageLoad} onUpdate={onUpdateImage} onRecognize={onRecognizeImage} />
                  )}
                  <button className="topic-item-delete" onClick={() => onDeleteTopicItem(block.id, item.id)} title="Remover item" aria-label="Remover item do tópico">
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : block.kind === 'text' ? (
        <div className="text-editor-block">
          <div className="inline-editor-toolbar">
            <button onClick={() => onFormatBlock(block.id, { bold: true })} title="Aplicar negrito ao bloco" aria-label="Aplicar negrito ao bloco">
              <Bold size={14} />
            </button>
            <button onClick={() => onFormatBlock(block.id, { italic: true })} title="Aplicar itálico ao bloco" aria-label="Aplicar itálico ao bloco">
              <Italic size={14} />
            </button>
            <TextColorMenu currentColor={getTextAppearance(block.html).color} onSelect={(color) => onFormatBlock(block.id, { color })} />
            <button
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
              <Merge size={14} />
              {mergeSelected && mergeSelectionCount === 1 ? 'Selecionado' : 'Mesclar seleção'}
            </button>
          </div>
          <AutoTextarea
            ariaLabel="Texto capturado"
            className="text-block"
            value={block.content}
            onChange={(value) => onUpdateBlock(block.id, value)}
            style={getTextAppearance(block.html)}
          />
        </div>
      ) : (
        <ImageEditor blockId={block.id} image={block} onImageLoad={onImageLoad} onUpdate={onUpdateImage} onRecognize={onRecognizeImage} />
      )}
    </article>
  )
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
        <button onClick={() => onUpdate(blockId, itemId, { rotation: ((rotation + 90) % 360) as 0 | 90 | 180 | 270 })}><RotateCw size={14} /> Girar</button>
        <button onClick={() => onRecognize(blockId, itemId, image.src)}><ScanText size={14} /> Extrair texto</button>
        <button onClick={() => setCropOpen(true)}>Recortar</button>
      </div>
      <div className="rotated-image-frame"><img alt={image.caption || 'Captura adicionada ao resumo'} src={image.src} onLoad={onImageLoad} style={{ transform: `rotate(${rotation}deg)` }} /></div>
      <figcaption><ImageIcon size={14} /><input aria-label="Legenda da imagem" placeholder={`${image.width} × ${image.height}px · adicionar legenda`} value={image.caption ?? ''} onChange={(event) => onUpdate(blockId, itemId, { caption: event.target.value })} /></figcaption>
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

function AutoTextarea({
  value,
  onChange,
  className,
  ariaLabel,
  style,
}: {
  value: string
  onChange: (value: string) => void
  className: string
  ariaLabel: string
  style?: CSSProperties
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

function TextColorMenu({ currentColor, onSelect, compact = false }: {
  currentColor?: string
  onSelect: (color: string) => void
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeWithEscape)
    return () => {
      window.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('keydown', closeWithEscape)
    }
  }, [open])

  return (
    <div className={`text-color-control${compact ? ' compact' : ''}`} ref={containerRef}>
      <button
        type="button"
        className="text-color-trigger"
        aria-label="Escolher cor do texto"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Cor do texto"
        onClick={() => setOpen((value) => !value)}
      >
        <Palette size={compact ? 13 : 14} />
        {!compact && <span>Cor</span>}
        <span className="current-color-mark" style={{ background: currentColor || 'linear-gradient(135deg, #25302e 0 48%, #f5f7f6 48% 52%, #ffffff 52%)' }} />
      </button>
      {open && (
        <div className="text-color-popover" role="menu" aria-label="Cores do texto">
          <span className="text-color-title">Cor do texto</span>
          <div className="text-color-grid">
            {TEXT_COLORS.map((color) => (
              <button
                key={color.label}
                type="button"
                className={((!currentColor && !color.value) || currentColor?.toLowerCase() === color.value.toLowerCase()) ? 'selected' : ''}
                role="menuitemradio"
                aria-checked={(!currentColor && !color.value) || currentColor?.toLowerCase() === color.value.toLowerCase()}
                aria-label={`Aplicar cor ${color.label}`}
                title={color.label}
                onClick={() => {
                  onSelect(color.value)
                  setOpen(false)
                }}
              >
                <span className={color.value ? 'color-swatch' : 'color-swatch automatic'} style={color.value ? { background: color.value } : undefined} />
                <span>{color.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
