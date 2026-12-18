import { v7 as uuid } from 'uuid'
import type { CaptureBlock, EditableBackup, LibraryFolder, SummaryDocument, TopicContentItem } from '../types'
import { sanitizeRichTextHtml } from './textFormatting'

export const MAX_IMPORT_BYTES = 64 * 1024 * 1024
export type ImportedDocument = { document: SummaryDocument; folder?: LibraryFolder; warnings: string[] }
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('O documento possui uma estrutura inválida.')
  return value as Record<string, unknown>
}
const text = (value: unknown, max: number) => {
  if (typeof value !== 'string' || value.length > max) throw Error('O documento contém um campo inválido ou muito grande.')
  return value
}
const identifier = (value: unknown) => { const id = text(value, 128); if (!id.trim()) throw Error('Identificador vazio.'); return id }
const date = (value: unknown) => { const result = text(value, 64); if (!Number.isFinite(Date.parse(result))) throw Error('Data inválida no documento.'); return result }

export function validateTransferDocument(value: unknown): SummaryDocument {
  const source = record(value)
  let count = 0
  const block = (value: unknown, nested: boolean): CaptureBlock => {
    if (++count > 20_000) throw Error('O documento excede o limite de blocos.')
    const item = record(value)
    const base = { id: identifier(item.id), createdAt: date(item.createdAt) }
    if (item.kind === 'image') {
      const src = text(item.src, MAX_IMPORT_BYTES)
      if (!/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/iu.test(src)) throw Error('Imagem inválida ou externa no documento.')
      const width = Number(item.width), height = Number(item.height)
      if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || width > 16384 || height > 16384 || width * height > 36_000_000) throw Error('Dimensões de imagem inválidas.')
      return { ...base, kind: 'image', src, width, height, caption: item.caption === undefined ? undefined : text(item.caption, 100_000),
        rotation: [0, 90, 180, 270].includes(Number(item.rotation)) ? item.rotation as 0 | 90 | 180 | 270 : 0,
        displayScale: typeof item.displayScale === 'number' && item.displayScale >= 25 && item.displayScale <= 100 ? item.displayScale : 100 }
    }
    if (item.kind !== 'text') throw Error('Tipo de bloco não suportado.')
    const result: Extract<CaptureBlock, { kind: 'text' }> = { ...base, kind: 'text', content: text(item.content, 4_000_000) }
    if (item.html !== undefined) result.html = sanitizeRichTextHtml(text(item.html, 8_000_000))
    if (!nested && item.isTopic === true) {
      if (item.items !== undefined && !Array.isArray(item.items)) throw Error('Itens do tópico inválidos.')
      result.isTopic = true
      result.items = ((item.items ?? []) as unknown[]).map((child) => block(child, true) as TopicContentItem)
    }
    return result
  }
  if (!Array.isArray(source.blocks) || source.blocks.length > 20_000) throw Error('Lista de blocos inválida.')
  const title = text(source.title, 240).trim()
  if (!title) throw Error('O título do documento está vazio.')
  const document: SummaryDocument = { id: identifier(source.id), title, createdAt: date(source.createdAt), updatedAt: date(source.updatedAt), blocks: source.blocks.map((item) => block(item, false)) }
  const ids = new Set<string>()
  for (const item of document.blocks.flatMap((item) => item.kind === 'text' ? [item, ...(item.items ?? [])] : [item])) {
    if (ids.has(item.id)) throw Error('O documento contém blocos repetidos.')
    ids.add(item.id)
  }
  if (source.folderId) document.folderId = identifier(source.folderId)
  return document
}

export function portableDocumentBytes(document: SummaryDocument, folder?: LibraryFolder) {
  const bytes = new TextEncoder().encode(JSON.stringify({ format: 'resumoselect.document', schemaVersion: 1, document, folder }))
  if (bytes.length > MAX_IMPORT_BYTES) throw Error('O resumo portátil excede o limite de 64 MB.')
  return bytes
}

export function readPortableDocument(bytes: Uint8Array): ImportedDocument {
  if (bytes.length > MAX_IMPORT_BYTES) throw Error('O arquivo excede o limite de 64 MB.')
  const source = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  if (source.format !== 'resumoselect.document' || source.schemaVersion !== 1) throw Error('Formato portátil não reconhecido. Para backups da biblioteca, use Restaurar backup.')
  const original = validateTransferDocument(source.document)
  let folder: LibraryFolder | undefined
  if (source.folder) { const candidate = record(source.folder); folder = { id: identifier(candidate.id), name: text(candidate.name, 80).trim() }; if (!folder.name) throw Error('Nome de pasta inválido.') }
  return { document: { ...original, id: uuid(), updatedAt: new Date().toISOString() }, folder, warnings: ['Será criada uma cópia editável na biblioteca. Os documentos existentes serão preservados.'] }
}

export function tryReadLibraryBackup(bytes: Uint8Array): EditableBackup | null {
  if (bytes.length > MAX_IMPORT_BYTES) return null
  try {
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const candidate = parsed as Record<string, unknown>
    if (!Array.isArray(candidate.documents)) return null
    const normalizedDocs = candidate.documents.map((doc) => {
      if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
        const d = doc as Record<string, unknown>
        if (Array.isArray(d.blocks)) {
          const blocks = d.blocks.map((block) => {
            if (block && typeof block === 'object' && !Array.isArray(block) && Array.isArray((block as Record<string, unknown>).items)) {
              const b = block as Record<string, unknown>
              return {
                ...b,
                items: (b.items as unknown[]).map((child) =>
                  child && typeof child === 'object' && !Array.isArray(child) && !('kind' in child) && typeof (child as Record<string, unknown>).content === 'string'
                    ? { ...(child as Record<string, unknown>), kind: 'text' }
                    : child,
                ),
              }
            }
            return block
          })
          return validateTransferDocument({ ...d, blocks })
        }
      }
      return validateTransferDocument(doc)
    })
    const folders: LibraryFolder[] = Array.isArray(candidate.folders)
      ? candidate.folders
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
          .map((item) => ({ id: identifier(item.id), name: text(item.name, 80).trim() }))
          .filter((item) => Boolean(item.name))
      : []
    const schemaVersion = typeof candidate.schemaVersion === 'number' ? candidate.schemaVersion : 2
    const exportedAt = typeof candidate.exportedAt === 'string' && Number.isFinite(Date.parse(candidate.exportedAt))
      ? candidate.exportedAt
      : new Date().toISOString()
    return { schemaVersion, exportedAt, documents: normalizedDocs, folders }
  } catch {
    return null
  }
}

export async function importDocumentFile(bytes: Uint8Array, name: string): Promise<ImportedDocument> {
  if (bytes.length > MAX_IMPORT_BYTES) throw Error('O arquivo excede o limite de 64 MB.')
  return /\.docx$/iu.test(name) ? (await import('./importDocx')).importDocx(bytes, name) : readPortableDocument(bytes)
}
