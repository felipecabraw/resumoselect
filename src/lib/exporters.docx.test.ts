// @vitest-environment jsdom

import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'

import type { SummaryDocument } from '../types'
import { createDocxBytes } from './exporters'

describe('DOCX export', () => {
  it('keeps ordered content, rich nested text, images and captions without duplicating list items', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const icon = await readFile(resolve(process.cwd(), 'public/app-icon.png'))
    const document: SummaryDocument = {
      id: 'docx-test',
      title: 'Resumo DOCX',
      createdAt: '2026-07-21T10:00:00.000Z',
      updatedAt: '2026-07-21T10:00:00.000Z',
      blocks: [{
        id: 'topic',
        kind: 'text',
        content: 'Primeiro Segundo',
        html: '<ul><li>Primeiro</li><li>Segundo</li></ul>',
        isTopic: true,
        createdAt: '2026-07-21T10:00:01.000Z',
        items: [
          {
            id: 'nested-text',
            kind: 'text',
            content: 'Trecho ainda\ncabe na mesma linha',
            html: '<strong>Trecho ainda</strong><br><span>cabe na mesma linha</span>',
            createdAt: '2026-07-21T10:00:02.000Z',
          },
          {
            id: 'nested-image',
            kind: 'image',
            src: `data:image/png;base64,${icon.toString('base64')}`,
            width: 512,
            height: 512,
            caption: 'Figura de validação',
            displayScale: 50,
            createdAt: '2026-07-21T10:00:03.000Z',
          },
        ],
      }],
    }

    const bytes = await createDocxBytes(document)
    const zip = await JSZip.loadAsync(bytes)
    const xml = await zip.file('word/document.xml')?.async('string')

    expect(xml).toBeTruthy()
    expect(xml?.match(/Primeiro/g)).toHaveLength(1)
    expect(xml?.match(/Segundo/g)).toHaveLength(1)
    expect(xml).toContain('Trecho ainda')
    expect(xml).toContain('cabe na mesma linha')
    expect(xml).toContain('Figura de validação')
    expect(xml).toContain('w:pStyle w:val="Heading1"')
    expect(xml).toContain('<w:numPr>')
    expect(xml).toContain('<w:jc w:val="both"/>')
    expect(xml).not.toContain('<w:br')
    expect(Object.keys(zip.files).some((path) => path.startsWith('word/media/'))).toBe(true)
  })

  it('exports native Word tables, blockquotes, ordered lists, underline, and highlights cleanly', async () => {
    const document: SummaryDocument = {
      id: 'docx-rich-test',
      title: 'Resumo Avançado',
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
      blocks: [
        {
          id: 'topic-1',
          kind: 'text',
          content: 'Remédios Constitucionais',
          isTopic: true,
          createdAt: '2026-12-26T10:00:01.000Z',
          items: [
            {
              id: 'tbl-1',
              kind: 'text',
              content: 'Remédio Objeto MS Direito líquido',
              html: '<table><thead><tr><th>Remédio</th><th>Objeto</th></tr></thead><tbody><tr><td>MS</td><td>Direito líquido e certo</td></tr></tbody></table>',
              createdAt: '2026-12-26T10:00:02.000Z',
            },
            {
              id: 'quote-1',
              kind: 'text',
              content: 'Art. 5º, LXIX da CF/88',
              html: '<blockquote><p><u>Art. 5º, LXIX</u> da <mark data-color="#fef08a">CF/88</mark></p></blockquote>',
              createdAt: '2026-12-26T10:00:03.000Z',
            },
            {
              id: 'ol-1',
              kind: 'text',
              content: 'Primeiro passo Segundo passo',
              html: '<ol><li>Primeiro passo</li><li>Segundo passo</li></ol>',
              createdAt: '2026-12-26T10:00:04.000Z',
            },
          ],
        },
      ],
    }

    const bytes = await createDocxBytes(document)
    const zip = await JSZip.loadAsync(bytes)
    const xml = await zip.file('word/document.xml')?.async('string')

    expect(xml).toContain('<w:tbl>')
    expect(xml).toContain('Direito líquido e certo')
    expect(xml).toContain('w:fill="F4FAF8"')
    expect(xml).toContain('<w:u w:val="single"/>')
    expect(xml).toContain('<w:highlight w:val="yellow"/>')
    expect(xml).toContain('1. ')
    expect(xml).toContain('2. ')
  })
})
