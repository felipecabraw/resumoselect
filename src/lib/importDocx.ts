import { Unzip, UnzipInflate, strFromU8 } from 'fflate'
import { v7 as uuid } from 'uuid'
import { appendCapture } from './documentModel'
import { sanitizeRichTextHtml } from './textFormatting'
import { MAX_IMPORT_BYTES, type ImportedDocument } from './documentTransfer'
import type { CaptureBlock, SummaryDocument } from '../types'

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const descendants = (node: Element | Document, namespace: string, name: string) => [...node.getElementsByTagNameNS(namespace, name)]
const attr = (node: Element | undefined, name: string) => node?.getAttributeNS(WORD, name) ?? ''
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** Inflate incrementally and bound actual output rather than trusting ZIP size declarations. */
export function unpackDocx(bytes: Uint8Array) {
  const files = new Map<string, Uint8Array>()
  let total = 0, entries = 0, failure: Error | null = null
  const unzip = new Unzip((file) => {
    if (++entries > 4000) throw Error('O DOCX contém arquivos demais.')
    if (!['word/document.xml', 'word/_rels/document.xml.rels'].includes(file.name) && !/^word\/media\/[^/]+$/u.test(file.name)) return
    if (files.has(file.name)) throw Error('O DOCX possui entradas repetidas.')
    const parts: Uint8Array[] = []; let size = 0
    file.ondata = (error, chunk, final) => {
      if (failure) return
      if (error) { failure = error; return }
      total += chunk.length; size += chunk.length
      if (total > MAX_IMPORT_BYTES || size > 16 * 1024 * 1024) { failure = Error('O conteúdo descompactado do DOCX excede os limites seguros.'); file.terminate(); return }
      parts.push(chunk)
      if (final) { const data = new Uint8Array(size); let offset = 0; for (const part of parts) { data.set(part, offset); offset += part.length } files.set(file.name, data) }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  for (let offset = 0; offset < bytes.length; offset += 4096) {
    unzip.push(bytes.subarray(offset, offset + 4096), offset + 4096 >= bytes.length)
    if (failure) throw failure
  }
  if (!files.has('word/document.xml')) throw Error('O arquivo não é um DOCX válido.')
  return files
}

function xml(bytes: Uint8Array) {
  const source = strFromU8(bytes)
  if (/<!DOCTYPE|<!ENTITY/iu.test(source)) throw Error('O DOCX contém declarações XML não permitidas.')
  const parsed = new DOMParser().parseFromString(source, 'application/xml')
  if (parsed.querySelector('parsererror')) throw Error('XML inválido no DOCX.')
  return parsed
}

async function imageBlock(bytes: Uint8Array, now: string): Promise<CaptureBlock | null> {
  const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg'
    : strFromU8(bytes.subarray(0, 4)) === 'RIFF' && strFromU8(bytes.subarray(8, 12)) === 'WEBP' ? 'image/webp' : null
  if (!type) return null
  const copy = new Uint8Array(bytes).buffer
  const blob = new Blob([copy], { type })
  // Decode only embedded raster data. No external URL is ever fetched.
  const bitmap = await createImageBitmap(blob)
  try {
    const { width, height } = bitmap
    if (!width || !height || width > 16384 || height > 16384 || width * height > 36_000_000) throw Error('Uma imagem do DOCX excede o limite seguro de dimensões.')
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw Error('Não foi possível converter uma imagem do DOCX.')
    context.drawImage(bitmap, 0, 0)
    return { id: uuid(), kind: 'image', src: canvas.toDataURL('image/png'), width, height, createdAt: now }
  } finally { bitmap.close() }
}

export async function importDocx(bytes: Uint8Array, name: string): Promise<ImportedDocument> {
  const files = unpackDocx(bytes)
  const documentXml = xml(files.get('word/document.xml')!)
  const relationships = new Map<string, string>()
  const relBytes = files.get('word/_rels/document.xml.rels')
  if (relBytes) for (const item of [...xml(relBytes).documentElement.children]) {
    const target = item.getAttribute('Target') ?? ''
    if (item.getAttribute('TargetMode') !== 'External' && /^media\/[^/]+$/u.test(target)) relationships.set(item.getAttribute('Id') ?? '', `word/${target}`)
  }
  const warnings = new Set(['Importação como cópia: tabelas, paginação, cabeçalhos, comentários e estilos complexos podem ser simplificados. Confira o resultado antes de exportar.'])
  const now = new Date().toISOString()
  let document: SummaryDocument = { id: uuid(), title: name.replace(/\.docx$/iu, '').slice(0, 80).trim() || 'Documento importado', createdAt: now, updatedAt: now, blocks: [] }
  let imageBytes = 0
  const paragraphs = descendants(documentXml, WORD, 'p')
  if (paragraphs.length > 10_000) throw Error('O DOCX possui parágrafos demais para importar.')
  for (const paragraph of paragraphs) {
    let content = '', html = ''
    for (const run of descendants(paragraph, WORD, 'r')) {
      let value = ''
      for (const node of [...run.children]) { if (node.localName === 't') value += node.textContent ?? ''; if (node.localName === 'br' || node.localName === 'cr') value += '\n'; if (node.localName === 'tab') value += '\t' }
      content += value
      let rich = escape(value).replaceAll('\n', '<br>')
      if (descendants(run, WORD, 'b').some((node) => !['0', 'false', 'off'].includes(attr(node, 'val')))) rich = `<strong>${rich}</strong>`
      if (descendants(run, WORD, 'i').some((node) => !['0', 'false', 'off'].includes(attr(node, 'val')))) rich = `<em>${rich}</em>`
      html += rich
    }
    if (content.trim()) {
      const style = attr(descendants(paragraph, WORD, 'pStyle')[0], 'val')
      const isTopic = /^(Heading[1-6]|T[íi]tulo[1-6])$/iu.test(style)
      const isList = descendants(paragraph, WORD, 'numPr').length > 0
      if (isList) { content = `• ${content}`; html = `• ${html}`; warnings.add('A numeração das listas foi convertida em marcadores.') }
      document = appendCapture(document, { id: uuid(), kind: 'text', content, html: sanitizeRichTextHtml(`<p>${html}</p>`), isTopic, ...(isTopic ? { items: [] } : {}), createdAt: now })
    }
    for (const blip of descendants(paragraph, DRAWING, 'blip')) {
      const path = relationships.get(blip.getAttributeNS(REL, 'embed') ?? '')
      if (!path || !files.has(path)) { warnings.add('Uma imagem externa ou não disponível não foi importada.'); continue }
      const image = await imageBlock(files.get(path)!, now)
      if (image) {
        imageBytes += image.kind === 'image' ? image.src.length : 0
        if (imageBytes > MAX_IMPORT_BYTES) throw Error('As imagens convertidas excedem o limite de 64 MB.')
        document = appendCapture(document, image)
      }
      else warnings.add('Uma imagem em formato não suportado não foi importada.')
    }
  }
  if (!document.blocks.length) throw Error('Nenhum texto ou imagem compatível foi encontrado no DOCX.')
  return { document, warnings: [...warnings] }
}
