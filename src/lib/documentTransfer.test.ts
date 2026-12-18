// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { portableDocumentBytes, readPortableDocument, tryReadLibraryBackup, validateTransferDocument } from './documentTransfer'
import { importDocx, unpackDocx } from './importDocx'
import type { SummaryDocument } from '../types'

const document: SummaryDocument = { id: 'original', title: 'Português', createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z', folderId: 'f1', blocks: [
  { id: 't1', kind: 'text', isTopic: true, content: 'Conceitos', items: [{ id: 'i1', kind: 'text', content: 'Acentuação', createdAt: '2026-12-09T00:00:00Z' }], createdAt: '2026-12-09T00:00:00Z' },
] }
describe('portable continuity', () => {
  it('preserves topics, content and folder while protecting an existing document id', () => {
    const imported = readPortableDocument(portableDocumentBytes(document, { id: 'f1', name: 'Português' }))
    expect(imported.document.id).not.toBe(document.id)
    expect(imported.document.blocks).toEqual(document.blocks)
    expect(imported.folder).toEqual({ id: 'f1', name: 'Português' })
  })
  it('rejects future formats, repeated blocks and externally hosted images', () => {
    expect(() => readPortableDocument(strToU8('{"format":"resumoselect.document","schemaVersion":99}'))).toThrow()
    expect(() => validateTransferDocument({ ...document, blocks: [...document.blocks, ...document.blocks] })).toThrow('repetidos')
    expect(() => validateTransferDocument({ ...document, blocks: [{ id: 'i', kind: 'image', src: 'https://example.com/tracker', width: 1, height: 1, createdAt: document.createdAt }] })).toThrow('externa')
  })
  it('sanitizes imported formatting', () => {
    const result = validateTransferDocument({ ...document, blocks: [{ ...document.blocks[0], html: '<p onclick="alert(1)">Seguro<script>alert(1)</script></p>' }] })
    expect(JSON.stringify(result)).not.toContain('onclick')
    expect(JSON.stringify(result)).not.toContain('<script>')
  })
  it('preserves image size, rotation and caption between computers', () => {
    const image = { id: 'image', kind: 'image' as const, src: 'data:image/png;base64,iVBORw0KGgo=', width: 120, height: 80, caption: 'Figura', displayScale: 55, rotation: 90 as const, createdAt: document.createdAt }
    const result = readPortableDocument(portableDocumentBytes({ ...document, blocks: [image] }))
    expect(result.document.blocks[0]).toEqual(image)
  })
  it('parses library JSON backups including legacy topic items without kind', () => {
    const legacyBackup = {
      schemaVersion: 1,
      exportedAt: '2026-12-09T00:00:00Z',
      folders: [{ id: 'f1', name: 'Português' }],
      documents: [{
        id: 'legacy-1',
        title: 'Resumo antigo',
        createdAt: '2026-12-09T00:00:00Z',
        updatedAt: '2026-12-09T00:00:00Z',
        folderId: 'f1',
        blocks: [{
          id: 't1',
          kind: 'text',
          isTopic: true,
          content: 'Tópico',
          createdAt: '2026-12-09T00:00:00Z',
          items: [{ id: 'i1', content: 'Item antigo sem kind', createdAt: '2026-12-09T00:00:00Z' }],
        }],
      }],
    }
    const parsed = tryReadLibraryBackup(strToU8(JSON.stringify(legacyBackup)))
    expect(parsed).not.toBeNull()
    expect(parsed?.documents).toHaveLength(1)
    expect(parsed?.folders).toEqual([{ id: 'f1', name: 'Português' }])
  })
})
describe('DOCX import', () => {
  const wrap = (body: string) => zipSync({ 'word/document.xml': strToU8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`) })
  it('imports headings and formatted paragraphs into editable topics', async () => {
    const bytes = wrap('<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Tópico</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Texto com acento: ação</w:t></w:r></w:p>')
    const imported = await importDocx(bytes, 'Aula.docx')
    expect(imported.document.title).toBe('Aula')
    const topic = imported.document.blocks[0]
    expect(topic).toMatchObject({ kind: 'text', isTopic: true, content: 'Tópico', items: [{ content: 'Texto com acento: ação' }] })
    if (topic.kind === 'text') expect(topic.items?.[0]).toMatchObject({ html: '<p><strong>Texto com acento: ação</strong></p>' })
  })
  it('rejects XML entities and bounded decompression overflow', async () => {
    const entity = zipSync({ 'word/document.xml': strToU8('<!DOCTYPE x [<!ENTITY x "bad">]><x/>') })
    await expect(importDocx(entity, 'bad.docx')).rejects.toThrow('XML')
    const bomb = zipSync({ 'word/document.xml': new Uint8Array(17 * 1024 * 1024) })
    expect(() => unpackDocx(bomb)).toThrow('descompactado')
  })
})
