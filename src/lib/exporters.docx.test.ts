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
})
