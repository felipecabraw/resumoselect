import type { CaptureBlock, SummaryDocument, TopicContentItem } from '../types'
import { mergeRichTextHtml } from './textFormatting'
import { normalizeTextFlow } from './textNormalization'

type LegacyTopicItem = Omit<Extract<TopicContentItem, { kind: 'text' }>, 'kind'> & { kind?: 'text' }

function normalizeItem(item: TopicContentItem | LegacyTopicItem): TopicContentItem {
  if ('src' in item) return item as TopicContentItem
  return { ...item, kind: 'text', content: normalizeTextFlow(item.content) }
}

export function normalizeDocument(document: SummaryDocument): SummaryDocument {
  let activeTopic: Extract<CaptureBlock, { kind: 'text' }> | null = null
  const blocks: CaptureBlock[] = []

  for (const original of document.blocks) {
    if (original.kind === 'text' && original.isTopic) {
      const topic = {
        ...original,
        content: normalizeTextFlow(original.content),
        items: (original.items ?? []).map((item) => normalizeItem(item as TopicContentItem | LegacyTopicItem)),
      }
      blocks.push(topic)
      activeTopic = topic
      continue
    }

    if (original.kind === 'image' && activeTopic) {
      activeTopic.items = [...(activeTopic.items ?? []), { ...original }]
      activeTopic.items.sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      continue
    }

    blocks.push(original.kind === 'text' ? { ...original, content: normalizeTextFlow(original.content) } : original)
  }

  return { ...document, blocks }
}

export function normalizeDocuments(documents: SummaryDocument[]) {
  return documents.map(normalizeDocument)
}

export function appendCapture(document: SummaryDocument, capture: CaptureBlock | TopicContentItem): SummaryDocument {
  const topicIndex = document.blocks.findLastIndex((block) => block.kind === 'text' && block.isTopic)
  const isTopic = capture.kind === 'text' && 'isTopic' in capture && capture.isTopic

  if (topicIndex < 0 || isTopic) {
    return { ...document, blocks: [...document.blocks, capture as CaptureBlock] }
  }

  const item: TopicContentItem = capture.kind === 'image'
    ? { ...capture }
    : {
        id: capture.id,
        kind: 'text',
        content: capture.content,
        html: capture.html,
        createdAt: capture.createdAt,
      }

  return {
    ...document,
    blocks: document.blocks.map((block, index) =>
      index === topicIndex && block.kind === 'text'
        ? { ...block, items: [...(block.items ?? []), item] }
        : block,
    ),
  }
}

export function undoLatestCapture(document: SummaryDocument): SummaryDocument {
  let latest: { createdAt: string; blockId: string; itemId?: string } | null = null
  for (const block of document.blocks) {
    if (!latest || block.createdAt > latest.createdAt) latest = { createdAt: block.createdAt, blockId: block.id }
    if (block.kind === 'text' && block.isTopic) {
      for (const item of block.items ?? []) {
        if (!latest || item.createdAt > latest.createdAt) latest = { createdAt: item.createdAt, blockId: block.id, itemId: item.id }
      }
    }
  }
  if (!latest) return document
  if (!latest.itemId) return { ...document, blocks: document.blocks.filter((block) => block.id !== latest?.blockId) }
  return {
    ...document,
    blocks: document.blocks.map((block) =>
      block.id === latest?.blockId && block.kind === 'text'
        ? { ...block, items: (block.items ?? []).filter((item) => item.id !== latest?.itemId) }
        : block,
    ),
  }
}

export function mergeSelectedTextBlocks(
  document: SummaryDocument,
  selectedBlockIds: string[],
): SummaryDocument | null {
  const selected = new Set(selectedBlockIds)
  if (selected.size < 2) return null

  const indexes = document.blocks
    .map((block, index) => (selected.has(block.id) ? index : -1))
    .filter((index) => index >= 0)
  if (indexes.length !== selected.size) return null
  if (indexes.some((index, position) => index !== indexes[0] + position)) return null

  const blocks = indexes.map((index) => document.blocks[index])
  if (blocks.some((block) => block.kind !== 'text' || block.isTopic)) return null

  const first = blocks[0] as Extract<CaptureBlock, { kind: 'text' }>
  const content = blocks
    .map((block) => (block as Extract<CaptureBlock, { kind: 'text' }>).content)
    .join('\n\n')
  const merged: CaptureBlock = {
    ...first,
    content,
    html: mergeRichTextHtml(blocks.map((block) => {
      const textBlock = block as Extract<CaptureBlock, { kind: 'text' }>
      return { content: textBlock.content, html: textBlock.html }
    })),
  }
  const nextBlocks = [...document.blocks]
  nextBlocks.splice(indexes[0], indexes.length, merged)
  return { ...document, blocks: nextBlocks }
}
