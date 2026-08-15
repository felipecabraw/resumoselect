import {
  AlignmentType,
  Document,
  HeadingLevel,
  HighlightColor,
  ImageRun,
  PageOrientation,
  Packer,
  Paragraph,
  TextRun,
} from 'docx'
import DOMPurify from 'dompurify'
import { jsPDF } from 'jspdf'

import type { CaptureBlock, SummaryDocument, TopicStyle } from '../types'
import { normalizeTextFlow } from './textNormalization'

const pageWidthPx = 720
const a4Page = {
  width: 595.28,
  height: 841.89,
}
const pdfMargin = 58
const pdfFooterTop = a4Page.height - 38
const pdfContentBottom = pdfFooterTop - 18
const pdfRegularFontFile = 'NotoSans-Regular.ttf'
const pdfBoldFontFile = 'NotoSans-Bold.ttf'
let pdfFontBase64Promise: Promise<[string, string]> | null = null

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const chunks: string[] = []
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + chunkSize)))
  }
  return btoa(chunks.join(''))
}

async function loadPdfFonts(pdf: jsPDF) {
  pdfFontBase64Promise ??= Promise.all([
    fetch('/fonts/NotoSans-Regular.ttf'),
    fetch('/fonts/NotoSans-Bold.ttf'),
  ]).then(async (responses) => {
    if (responses.some((response) => !response.ok)) throw new Error('As fontes do PDF não foram encontradas.')
    return Promise.all(responses.map(async (response) => arrayBufferToBase64(await response.arrayBuffer()))) as Promise<[string, string]>
  })

  const [regular, bold] = await pdfFontBase64Promise
  pdf.addFileToVFS(pdfRegularFontFile, regular)
  pdf.addFileToVFS(pdfBoldFontFile, bold)
  pdf.addFont(pdfRegularFontFile, 'NotoSans', 'normal')
  pdf.addFont(pdfRegularFontFile, 'NotoSans', 'italic')
  pdf.addFont(pdfBoldFontFile, 'NotoSans', 'bold')
  pdf.addFont(pdfBoldFontFile, 'NotoSans', 'bolditalic')
}
function pdfTextAppearance(html?: string) {
  if (!html) return {}
  const bold = /<(b|strong)(\s|>)/i.test(html) || /font-weight\s*:\s*(bold|[6-9]00)/i.test(html)
  const italic = /<(i|em)(\s|>)/i.test(html) || /font-style\s*:\s*italic/i.test(html)
  const color = html.match(/(?:color\s*:\s*|color=["']?)(#[0-9a-f]{6})/i)?.[1]
  return {
    style: bold && italic ? 'bolditalic' as const : bold ? 'bold' as const : italic ? 'italic' as const : 'normal' as const,
    color: color
      ? [Number.parseInt(color.slice(1, 3), 16), Number.parseInt(color.slice(3, 5), 16), Number.parseInt(color.slice(5, 7), 16)] as [number, number, number]
      : undefined,
  }
}

function dataUrlToArrayBuffer(dataUrl: string) {
  const separator = dataUrl.indexOf(',')
  if (separator < 0 || !dataUrl.slice(0, separator).includes(';base64')) {
    throw new Error('Uma imagem incorporada possui dados inválidos.')
  }

  let binary: string
  try {
    binary = atob(dataUrl.slice(separator + 1))
  } catch {
    throw new Error('Não foi possível decodificar uma imagem incorporada.')
  }
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer
}

function imageDimensions(block: Extract<CaptureBlock, { kind: 'image' }>, maxWidth = 520, maxHeight = 420) {
  const displayScale = Math.min(1, Math.max(0.25, (block.displayScale ?? 100) / 100))
  const ratio = Math.min(1, (maxWidth * displayScale) / block.width, maxHeight / block.height)
  return {
    width: Math.round(block.width * ratio),
    height: Math.round(block.height * ratio),
  }
}

async function prepareImageForExport(block: Extract<CaptureBlock, { kind: 'image' }>) {
  const rotation = block.rotation ?? 0
  if (rotation === 0 || typeof Image === 'undefined') return block

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image()
    element.onload = () => resolve(element)
    element.onerror = () => reject(new Error('Não foi possível preparar uma imagem para exportação.'))
    element.src = block.src
  })
  const swapSides = rotation === 90 || rotation === 270
  const canvas = document.createElement('canvas')
  canvas.width = swapSides ? block.height : block.width
  canvas.height = swapSides ? block.width : block.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Não foi possível rotacionar uma imagem para exportação.')
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate((rotation * Math.PI) / 180)
  context.drawImage(image, -block.width / 2, -block.height / 2, block.width, block.height)
  return {
    ...block,
    src: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    rotation: 0 as const,
  }
}

function textLines(text: string) {
  const normalized = normalizeTextFlow(text)
  const lines = normalized.split('\n')

  while (lines.length > 0 && !lines[0].trim()) lines.shift()
  while (lines.length > 0 && !lines.at(-1)?.trim()) lines.pop()

  return lines.length > 0 ? lines : ['']
}

export function justifiedWordLayout(
  line: string,
  maxWidth: number,
  measureText: (value: string) => number,
) {
  const words = line.trim().split(/\s+/u).filter(Boolean)
  if (words.length < 3 || !Number.isFinite(maxWidth) || maxWidth <= 0) return null

  const widths = words.map(measureText)
  const wordsWidth = widths.reduce((total, width) => total + width, 0)
  const naturalWidth = wordsWidth + measureText(' ') * (words.length - 1)
  if (naturalWidth < maxWidth * 0.55 || naturalWidth > maxWidth) return null

  const gap = (maxWidth - wordsWidth) / (words.length - 1)
  if (!Number.isFinite(gap) || gap < 0) return null

  let offset = 0
  return words.map((word, index) => {
    const entry = { word, offset }
    offset += widths[index] + gap
    return entry
  })
}

function sanitizedHtml(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'b',
      'blockquote',
      'br',
      'div',
      'em',
      'font',
      'i',
      'li',
      'ol',
      'p',
      'span',
      'strong',
      'sub',
      'sup',
      'u',
      'ul',
    ],
    ALLOWED_ATTR: ['color', 'style'],
  })
}

function normalizeDocxColor(color: string | null) {
  if (!color) return undefined
  const probe = document.createElement('span')
  probe.style.color = color
  document.body.appendChild(probe)
  const computed = getComputedStyle(probe).color
  probe.remove()

  const rgb = computed.match(/\d+/g)?.slice(0, 3).map(Number)
  if (!rgb || rgb.length < 3) return undefined
  return rgb.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase()
}

function normalizeDocxHighlight(color: string | null) {
  const normalized = normalizeDocxColor(color)
  if (!normalized) return undefined
  const highlights: Record<string, (typeof HighlightColor)[keyof typeof HighlightColor]> = {
    FFF2A8: HighlightColor.YELLOW,
    CFEBDD: HighlightColor.GREEN,
    D7E8FF: HighlightColor.CYAN,
    FADADD: HighlightColor.MAGENTA,
    E8DDF8: HighlightColor.LIGHT_GRAY,
  }
  return highlights[normalized] ?? HighlightColor.YELLOW
}

type DocxRunStyle = {
  bold?: boolean
  italics?: boolean
  color?: string
  highlight?: (typeof HighlightColor)[keyof typeof HighlightColor]
}

function inheritedRunStyle(element: Element, parent: DocxRunStyle) {
  const tag = element.tagName.toLowerCase()
  const style = (element as HTMLElement).style
  const weight = style.fontWeight
  const color = normalizeDocxColor(style.color || element.getAttribute('color'))
  const highlight = normalizeDocxHighlight(style.backgroundColor)

  return {
    bold: parent.bold || tag === 'b' || tag === 'strong' || Number.parseInt(weight, 10) >= 600 || weight === 'bold',
    italics: parent.italics || tag === 'i' || tag === 'em' || style.fontStyle === 'italic',
    color: color ?? parent.color,
    highlight: highlight ?? parent.highlight,
  }
}

function nodeToRuns(node: Node, style: DocxRunStyle): TextRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.replace(/[\s\u00a0]+/gu, ' ') ?? ''
    return text ? [new TextRun({ text, bold: style.bold, italics: style.italics, color: style.color, highlight: style.highlight, size: 23, font: 'Aptos' })] : []
  }

  if (!(node instanceof Element)) return []
  if (node.tagName.toLowerCase() === 'br') return [new TextRun({ text: ' ' })]

  const nextStyle = inheritedRunStyle(node, style)
  const runs = Array.from(node.childNodes).flatMap((child) => nodeToRuns(child, nextStyle))
  return ['blockquote', 'div', 'li', 'ol', 'p', 'ul'].includes(node.tagName.toLowerCase())
    ? [...runs, new TextRun({ text: ' ', size: 23, font: 'Aptos' })]
    : runs
}

function topicLabel(topicNumber: number, topicStyle: TopicStyle = 'numeric') {
  if (topicStyle === 'bullet') return '\u2022'
  if (topicStyle === 'nominal') return `T\u00f3pico ${topicNumber}:`
  return `${topicNumber})`
}

function htmlToTopicParagraphs(topicNumber: number, html: string, fallback: string, topicStyle: TopicStyle = 'numeric') {
  const parser = new DOMParser()
  const parsed = parser.parseFromString(sanitizedHtml(html), 'text/html')
  const runs = Array.from(parsed.body.childNodes).flatMap((node) => nodeToRuns(node, {}))
  if (runs.length === 0) return createTopicParagraphs(topicNumber, fallback, topicStyle)

  return [new Paragraph({
    children: [
      new TextRun({
        text: `${topicLabel(topicNumber, topicStyle)} `,
        bold: true,
        size: 23,
        color: '25302E',
        font: 'Aptos',
      }),
      ...runs,
    ],
    alignment: AlignmentType.JUSTIFIED,
    heading: HeadingLevel.HEADING_1,
    keepNext: true,
    spacing: { before: 160, after: 260, line: 330 },
    indent: { hanging: 360 },
  })]
}

function createTopicParagraphs(topicNumber: number, text: string, topicStyle: TopicStyle = 'numeric') {
  const lines = textLines(text)
  const label = topicLabel(topicNumber, topicStyle)
  return lines.map(
    (line, index) =>
      new Paragraph({
        children: [
          new TextRun({
            text: index === 0 ? `${label} ${line}` : line,
            bold: index === 0,
            size: 23,
            color: '25302E',
            font: 'Aptos',
          }),
        ],
        alignment: AlignmentType.JUSTIFIED,
        heading: index === 0 ? HeadingLevel.HEADING_1 : undefined,
        keepNext: index === 0,
        spacing: {
          before: index === 0 ? 160 : 0,
          after: index === lines.length - 1 ? 260 : 60,
          line: 330,
        },
        indent: index === 0 ? { hanging: 360 } : { left: 360 },
      }),
  )
}

function createPlainTextParagraphs(text: string) {
  const lines = textLines(text)
  return lines.map(
    (line, index) =>
      new Paragraph({
        children: [
          new TextRun({
            text: line,
            size: 23,
            color: '25302E',
            font: 'Aptos',
          }),
        ],
        alignment: AlignmentType.JUSTIFIED,
        spacing: {
          before: index === 0 ? 120 : 0,
          after: index === lines.length - 1 ? 220 : 60,
          line: 330,
        },
      }),
  )
}

async function createTopicContentParagraphs(items: NonNullable<Extract<CaptureBlock, { kind: 'text' }>['items']>) {
  const paragraphs: Paragraph[] = []
  for (const item of items) {
    if (item.kind === 'image') {
      const prepared = await prepareImageForExport(item)
      paragraphs.push(new Paragraph({
        children: [new ImageRun({
          data: await dataUrlToArrayBuffer(prepared.src),
          type: 'png',
          transformation: imageDimensions(prepared, 500, 380),
        })],
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 120 },
        indent: { left: 420 },
      }))
      if (item.caption?.trim()) {
        paragraphs.push(new Paragraph({
          children: [new TextRun({ text: item.caption.trim(), italics: true, size: 19, color: '66736F', font: 'Aptos' })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          indent: { left: 420 },
        }))
      }
      continue
    }
    let children: TextRun[] = []
    if (item.html) {
      const parser = new DOMParser()
      const parsed = parser.parseFromString(sanitizedHtml(item.html), 'text/html')
      children = Array.from(parsed.body.childNodes).flatMap((node) => nodeToRuns(node, {}))
    }
    if (children.length === 0) {
      children = [new TextRun({ text: normalizeTextFlow(item.content), size: 23, color: '25302E', font: 'Aptos' })]
    }
    paragraphs.push(new Paragraph({
      children,
      bullet: { level: 0 },
      alignment: AlignmentType.JUSTIFIED,
      spacing: { before: 0, after: 80, line: 330 },
      indent: { left: 720, hanging: 360 },
    }))
  }
  return paragraphs
}

export async function createDocxBytes(document: SummaryDocument, topicStyle: TopicStyle = 'numeric') {
  const children: Paragraph[] = [
    new Paragraph({
      children: [
        new TextRun({
          text: document.title,
          bold: true,
          size: 36,
          color: '17201F',
          font: 'Aptos Display',
        }),
      ],
      heading: HeadingLevel.TITLE,
      spacing: { after: 160 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Resumo gerado em ${new Date().toLocaleDateString('pt-BR')}`,
          size: 20,
          color: '66736F',
          font: 'Aptos',
        }),
      ],
      spacing: { after: 360 },
      border: {
        bottom: {
          color: 'DFE7E4',
          size: 8,
          style: 'single',
        },
      },
    }),
  ]

  let topicCount = 0

  for (const block of document.blocks) {
    const topicNumber = block.kind === 'text' && block.isTopic ? (topicCount += 1) : topicCount

    if (block.kind === 'text') {
      if (block.isTopic) {
        children.push(
          ...(block.html
            ? htmlToTopicParagraphs(topicNumber, block.html, block.content, topicStyle)
            : createTopicParagraphs(topicNumber, block.content, topicStyle)),
          ...(await createTopicContentParagraphs(block.items ?? [])),
        )
        continue
      }

      children.push(...createPlainTextParagraphs(block.content))
      continue
    }

    const prepared = await prepareImageForExport(block)
    const imageBytes = await dataUrlToArrayBuffer(prepared.src)
    children.push(
      new Paragraph({
        children: [
          new ImageRun({
            data: imageBytes,
            type: 'png',
            transformation: imageDimensions(prepared, 540, 430),
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { before: 180, after: 80 },
      }),
    )
    if (block.caption?.trim()) {
      children.push(new Paragraph({
        children: [new TextRun({ text: block.caption.trim(), italics: true, size: 19, color: '66736F', font: 'Aptos' })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
      }))
    }
  }

  if (document.blocks.length === 0) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'Nenhum conteúdo capturado.',
            italics: true,
            color: '66736F',
            font: 'Aptos',
          }),
        ],
        spacing: { after: 220 },
      }),
    )
  }

  const doc = new Document({
    creator: 'ResumoSelect',
    title: document.title,
    styles: {
      paragraphStyles: [
        {
          id: 'Normal',
          name: 'Normal',
          run: {
            font: 'Aptos',
            size: 23,
            color: '25302E',
          },
          paragraph: {
            spacing: { line: 330 },
          },
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.PORTRAIT,
              width: 11906,
              height: 16838,
            },
            margin: {
              top: 1134,
              right: 1134,
              bottom: 1134,
              left: 1134,
            },
          },
        },
        children,
      },
    ],
  })

  return new Uint8Array(await Packer.toArrayBuffer(doc))
}

export async function createPdfBytes(document: SummaryDocument, topicStyle: TopicStyle = 'numeric') {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
  await loadPdfFonts(pdf)
  pdf.setProperties({
    title: document.title,
    subject: 'Resumo estruturado',
    author: 'ResumoSelect',
    creator: 'ResumoSelect',
  })
  const contentWidth = a4Page.width - pdfMargin * 2
  let cursorY = pdfMargin

  const nextPage = () => {
    pdf.addPage()
    cursorY = pdfMargin
  }

  const ensureSpace = (height: number) => {
    if (cursorY + height > pdfContentBottom) nextPage()
  }

  const drawTextLine = (
    line: string,
    x: number,
    y: number,
    maxWidth: number,
    justify: boolean,
  ) => {
    const layout = justify
      ? justifiedWordLayout(line, maxWidth, (value) => pdf.getTextWidth(value))
      : null
    if (!layout) {
      pdf.text(line, x, y)
      return
    }
    layout.forEach(({ word, offset }) => pdf.text(word, x + offset, y))
  }

  const addText = (
    value: string,
    options: {
      size?: number
      style?: 'normal' | 'bold' | 'italic' | 'bolditalic'
      color?: [number, number, number]
      indent?: number
      before?: number
      after?: number
      lineHeight?: number
      justify?: boolean
    } = {},
  ) => {
    const size = options.size ?? 11.5
    const lineHeight = options.lineHeight ?? size * 1.48
    const indent = options.indent ?? 0
    cursorY += options.before ?? 0
    pdf.setFont('NotoSans', options.style ?? 'normal')
    pdf.setFontSize(size)
    const [red, green, blue] = options.color ?? [37, 48, 46]
    pdf.setTextColor(red, green, blue)

    textLines(value).forEach((paragraph, paragraphIndex, paragraphs) => {
      const lines = pdf.splitTextToSize(paragraph || ' ', contentWidth - indent) as string[]
      for (const [lineIndex, line] of lines.entries()) {
        ensureSpace(lineHeight)
        const justify = options.justify && lineIndex < lines.length - 1 && line.trim().includes(' ')
        drawTextLine(line, pdfMargin + indent, cursorY, contentWidth - indent, Boolean(justify))
        cursorY += lineHeight
      }
      if (paragraphIndex < paragraphs.length - 1) cursorY += lineHeight * 0.25
    })
    cursorY += options.after ?? 8
  }

  const addImage = async (original: Extract<CaptureBlock, { kind: 'image' }>, indent = 0) => {
    const image = await prepareImageForExport(original)
    if (!Number.isFinite(image.width) || !Number.isFinite(image.height) || image.width <= 0 || image.height <= 0) {
      throw new Error('Uma imagem possui dimensões inválidas.')
    }
    const mime = image.src.match(/^data:image\/(png|jpe?g|webp);base64,/i)?.[1]?.toLowerCase()
    if (!mime) throw new Error('Uma imagem possui formato inválido. Use PNG, JPEG ou WebP.')
    const displayScale = Math.min(1, Math.max(0.25, (image.displayScale ?? 100) / 100))
    const availableWidth = contentWidth - indent
    const maxWidth = availableWidth * displayScale
    const maxHeight = 360
    const ratio = Math.min(1, maxWidth / image.width, maxHeight / image.height)
    const width = Math.max(1, image.width * ratio)
    const height = Math.max(1, image.height * ratio)
    ensureSpace(height + 18)
    const x = pdfMargin + indent + Math.max(0, (availableWidth - width) / 2)
    const format = mime === 'jpg' || mime === 'jpeg' ? 'JPEG' : mime.toUpperCase()
    pdf.addImage(image.src, format, x, cursorY, width, height)
    cursorY += height + 18
    if (image.caption?.trim()) {
      addText(image.caption.trim(), { size: 9.5, style: 'italic', color: [102, 115, 111], indent, after: 10 })
    }
  }

  const addTopicHeading = (topicNumber: number, title: string, appearance: ReturnType<typeof pdfTextAppearance>) => {
    const label = topicLabel(topicNumber, topicStyle)
    const labelWidth = topicStyle === 'nominal' ? 72 : 34
    pdf.setFont('NotoSans', appearance.style === 'italic' || appearance.style === 'bolditalic' ? 'bolditalic' : 'bold')
    pdf.setFontSize(12.5)
    const lines = pdf.splitTextToSize(title || 'Tópico sem título', contentWidth - labelWidth - 34) as string[]
    const lineHeight = 17
    const boxHeight = Math.max(42, lines.length * lineHeight + 18)
    ensureSpace(boxHeight + 38)

    pdf.setFillColor(232, 245, 241)
    pdf.setDrawColor(187, 221, 212)
    pdf.roundedRect(pdfMargin, cursorY, contentWidth, boxHeight, 7, 7, 'FD')
    pdf.setFillColor(15, 138, 123)
    pdf.roundedRect(pdfMargin, cursorY, 5, boxHeight, 2, 2, 'F')
    pdf.setFillColor(15, 138, 123)
    pdf.roundedRect(pdfMargin + 14, cursorY + 10, labelWidth, 22, 5, 5, 'F')
    pdf.setFont('NotoSans', 'bold')
    pdf.setFontSize(topicStyle === 'nominal' ? 8.5 : 10.5)
    pdf.setTextColor(255, 255, 255)
    pdf.text(label, pdfMargin + 14 + labelWidth / 2, cursorY + 25, { align: 'center' })

    pdf.setFont('NotoSans', appearance.style === 'italic' || appearance.style === 'bolditalic' ? 'bolditalic' : 'bold')
    pdf.setFontSize(12.5)
    const [red, green, blue] = appearance.color ?? [23, 32, 31]
    pdf.setTextColor(red, green, blue)
    lines.forEach((line, index) => {
      pdf.text(line, pdfMargin + labelWidth + 28, cursorY + 18 + index * lineHeight)
    })
    cursorY += boxHeight + 10
  }

  const addBulletText = (value: string, appearance: ReturnType<typeof pdfTextAppearance>) => {
    const size = 11.2
    const lineHeight = 16.4
    const bulletX = pdfMargin + 16
    const textX = pdfMargin + 32
    const textWidth = contentWidth - 42
    cursorY += 2
    pdf.setFont('NotoSans', appearance.style ?? 'normal')
    pdf.setFontSize(size)
    const [red, green, blue] = appearance.color ?? [37, 48, 46]
    pdf.setTextColor(red, green, blue)

    textLines(value).forEach((paragraph, paragraphIndex) => {
      const lines = pdf.splitTextToSize(paragraph || ' ', textWidth) as string[]
      lines.forEach((line, lineIndex) => {
        ensureSpace(lineHeight)
        if (lineIndex === 0) {
          pdf.setFont('NotoSans', 'bold')
          pdf.setTextColor(15, 138, 123)
          pdf.text('•', bulletX, cursorY)
          pdf.setFont('NotoSans', appearance.style ?? 'normal')
          pdf.setTextColor(red, green, blue)
        }
        const justify = lineIndex < lines.length - 1 && line.trim().includes(' ')
        drawTextLine(line, textX, cursorY, textWidth, justify)
        cursorY += lineHeight
      })
      if (paragraphIndex < textLines(value).length - 1) cursorY += 3
    })
    cursorY += 6
  }

  const topicTotal = document.blocks.filter((block) => block.kind === 'text' && block.isTopic).length
  const itemTotal = document.blocks.reduce(
    (total, block) => total + (block.kind === 'text' && block.isTopic ? (block.items ?? []).length : 1),
    0,
  )
  addText('RESUMO ESTRUTURADO', { size: 8.5, style: 'bold', color: [15, 138, 123], after: 7, lineHeight: 10 })
  addText(document.title, { size: 21, style: 'bold', color: [23, 32, 31], after: 7, lineHeight: 25 })
  addText(`${topicTotal} tópico(s)  •  ${itemTotal} item(ns)  •  Gerado em ${new Date().toLocaleDateString('pt-BR')}`, {
    size: 9,
    color: [102, 115, 111],
    after: 13,
    lineHeight: 12,
  })
  pdf.setDrawColor(15, 138, 123)
  pdf.setLineWidth(2)
  pdf.line(pdfMargin, cursorY, a4Page.width - pdfMargin, cursorY)
  pdf.setLineWidth(0.2)
  cursorY += 22

  if (document.blocks.length === 0) {
    addText('Nenhum conteúdo capturado.', { style: 'italic', color: [102, 115, 111] })
  }

  let topicCount = 0
  for (const block of document.blocks) {
    if (block.kind === 'image') {
      await addImage(block)
      continue
    }
    if (!block.isTopic) {
      addText(block.content, { ...pdfTextAppearance(block.html), after: 12, justify: true })
      continue
    }

    topicCount += 1
    const topicAppearance = pdfTextAppearance(block.html)
    addTopicHeading(topicCount, block.content, topicAppearance)
    for (const item of block.items ?? []) {
      if (item.kind === 'image') await addImage(item, 24)
      else addBulletText(item.content, pdfTextAppearance(item.html))
    }
    cursorY += 8
  }

  addFooter(pdf)
  return new Uint8Array(pdf.output('arraybuffer'))
}

function addFooter(pdf: jsPDF) {
  const pageCount = pdf.getNumberOfPages()

  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page)
    pdf.setDrawColor(223, 231, 228)
    pdf.line(pdfMargin, a4Page.height - 38, a4Page.width - pdfMargin, a4Page.height - 38)
    pdf.setFont('NotoSans', 'normal')
    pdf.setFontSize(8)
    pdf.setTextColor(102, 115, 111)
    pdf.text('ResumoSelect', pdfMargin, a4Page.height - 22)
    pdf.text(`Página ${page} de ${pageCount}`, a4Page.width - pdfMargin, a4Page.height - 22, {
      align: 'right',
    })
  }
}

export function documentWordCount(document: SummaryDocument) {
  return document.blocks
    .filter((block) => block.kind === 'text')
    .reduce(
      (total, block) =>
        total +
        block.content.trim().split(/\s+/).filter(Boolean).length +
        (block.items ?? []).reduce(
          (itemTotal, item) => itemTotal + (item.kind === 'text' ? item.content.trim().split(/\s+/).filter(Boolean).length : 0),
          0,
        ),
      0,
    )
}

export function estimatePageCount(document: SummaryDocument) {
  const textPages = Math.max(1, Math.ceil(documentWordCount(document) / 520))
  const imageCount = document.blocks.reduce(
    (total, block) => total + (block.kind === 'image' ? 1 : block.kind === 'text' ? (block.items ?? []).filter((item) => item.kind === 'image').length : 0),
    0,
  )
  const imagePages = Math.ceil(imageCount / 3)
  return Math.max(textPages, imagePages)
}

export { pageWidthPx }
