import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

import type { SummaryDocument } from '../types'
import { createPdfBytes, documentWordCount, justifiedWordLayout } from './exporters'

let fixturePng = ''

function documentWithText(text: string): SummaryDocument {
  return {
    id: 'documento-teste',
    title: 'Resumo de validação',
    createdAt: '2026-07-21T10:00:00.000Z',
    updatedAt: '2026-07-21T10:00:00.000Z',
    blocks: [
      {
        id: 'topico-1',
        kind: 'text',
        content: 'Tópico com acentuação jurídica',
        isTopic: true,
        createdAt: '2026-07-21T10:00:01.000Z',
        items: [
          {
            id: 'texto-1',
            kind: 'text',
            content: text,
            createdAt: '2026-07-21T10:00:02.000Z',
          },
        ],
      },
    ],
  }
}

describe('PDF export', () => {
  beforeAll(async () => {
    const { readFile } = await import('node:fs/promises')
    const icon = await readFile(new URL('../../public/app-icon.png', import.meta.url))
    const regular = await readFile(new URL('../../public/fonts/NotoSans-Regular.ttf', import.meta.url))
    const bold = await readFile(new URL('../../public/fonts/NotoSans-Bold.ttf', import.meta.url))
    fixturePng = `data:image/png;base64,${icon.toString('base64')}`
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      return new Response(url.includes('Bold') ? bold : regular)
    }))
  })

  it('paginates a large searchable-text document without a browser canvas', async () => {
    const paragraph = 'Informação jurídica preservada em ordem cronológica para consulta posterior. '
    const document = documentWithText(paragraph.repeat(900))

    const bytes = await createPdfBytes(document)
    const header = new TextDecoder('latin1').decode(bytes.slice(0, 8))
    const parsed = await getDocument({ data: bytes.slice() }).promise
    const extractedPages = await Promise.all(
      Array.from({ length: parsed.numPages }, async (_, index) => {
        const page = await parsed.getPage(index + 1)
        const content = await page.getTextContent()
        return content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
      }),
    )
    const extracted = extractedPages.join(' ')

    expect(header).toContain('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(10_000)
    expect(documentWordCount(document)).toBeGreaterThan(7_000)
    expect(parsed.numPages).toBeGreaterThan(5)
    expect(extracted).toContain('Tópico com acentuação jurídica')
    expect(extracted).toContain('Informação jurídica preservada')
    expect(extracted).toContain(`Página ${parsed.numPages} de ${parsed.numPages}`)
  }, 15_000)

  it('exports an empty document with an explanatory message', async () => {
    const empty = documentWithText('')
    empty.blocks = []
    const bytes = await createPdfBytes(empty)
    const parsed = await getDocument({ data: bytes.slice() }).promise
    const page = await parsed.getPage(1)
    const content = await page.getTextContent()
    const extracted = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')

    expect(parsed.numPages).toBe(1)
    expect(extracted).toContain('Nenhum conteúdo capturado.')
  })

  it('removes artificial line wrapping from exported PDF text', async () => {
    const document = documentWithText(
      'Este trecho ainda\ncabe no mesmo parágrafo e deve fluir normalmente, preservando a leitura contínua do conteúdo jurídico, a distribuição equilibrada das palavras e a apresentação profissional do resumo quando o documento for exportado. A interpretação deve considerar a finalidade da norma, a segurança jurídica e as circunstâncias concretas examinadas pelo estudante.',
    )
    const bytes = await createPdfBytes(document)
    const parsed = await getDocument({ data: bytes.slice() }).promise
    const page = await parsed.getPage(1)
    const content = await page.getTextContent()
    const extracted = content.items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' ')

    expect(extracted).toContain('Este trecho ainda cabe no mesmo parágrafo')
  })

  it('exports structured tables, blockquotes, and ordered lists cleanly to PDF', async () => {
    const document: SummaryDocument = {
      id: 'pdf-rich',
      title: 'Resumo Rico PDF',
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
      blocks: [
        {
          id: 't1',
          kind: 'text',
          content: 'Prazos Processuais',
          isTopic: true,
          createdAt: '2026-12-26T10:00:01.000Z',
          items: [
            {
              id: 'tbl',
              kind: 'text',
              content: 'Recurso Prazo Apelação 15 dias',
              html: '<table><thead><tr><th>Recurso</th><th>Prazo</th></tr></thead><tbody><tr><td>Apelação</td><td>15 dias úteis</td></tr></tbody></table>',
              createdAt: '2026-12-26T10:00:02.000Z',
            },
            {
              id: 'q1',
              kind: 'text',
              content: 'Súmula vinculante aplicável',
              html: '<blockquote>Súmula vinculante aplicável</blockquote>',
              createdAt: '2026-12-26T10:00:03.000Z',
            },
            {
              id: 'ol',
              kind: 'text',
              content: 'Interpor recurso Aguardar juízo',
              html: '<ol><li>Interpor recurso</li><li>Aguardar juízo</li></ol>',
              createdAt: '2026-12-26T10:00:04.000Z',
            },
          ],
        },
      ],
    }

    const bytes = await createPdfBytes(document)
    const parsed = await getDocument({ data: bytes.slice() }).promise
    const page = await parsed.getPage(1)
    const content = await page.getTextContent()
    const extracted = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')

    expect(extracted).toContain('Apelação')
    expect(extracted).toContain('15 dias úteis')
    expect(extracted).toContain('Súmula vinculante aplicável')
    expect(extracted).toContain('1.')
    expect(extracted).toContain('Interpor recurso')
  })

  it('distributes words across the full line width when justifying paragraphs', () => {
    const widths: Record<string, number> = {
      ' ': 4,
      Texto: 22,
      jurídico: 31,
      organizado: 38,
      para: 18,
      estudo: 25,
    }
    const layout = justifiedWordLayout(
      'Texto jurídico organizado para estudo',
      180,
      (value) => widths[value] ?? 0,
    )

    expect(layout).not.toBeNull()
    const last = layout?.at(-1)
    expect(last?.offset).toBeCloseTo(155)
    expect((last?.offset ?? 0) + widths.estudo).toBeCloseTo(180)
  })

  it('preserves image captions in a topic export', async () => {
    const document = documentWithText('Texto antes da imagem')
    const topic = document.blocks[0]
    if (topic.kind !== 'text') throw new Error('invalid fixture')
    topic.items?.push({
      id: 'imagem-1',
      kind: 'image',
      src: fixturePng,
      width: 512,
      height: 512,
      caption: 'Legenda acessível da captura',
      displayScale: 50,
      rotation: 90,
      createdAt: '2026-07-21T10:00:03.000Z',
    })

    const bytes = await createPdfBytes(document)
    const parsed = await getDocument({ data: bytes.slice() }).promise
    const page = await parsed.getPage(1)
    const content = await page.getTextContent()
    const extracted = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')

    expect(extracted).toContain('Texto antes da imagem')
    expect(extracted).toContain('Legenda acessível da captura')
  })
})
