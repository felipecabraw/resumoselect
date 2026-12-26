import { describe, expect, it } from 'vitest'

import type { LibraryFolder, SummaryDocument } from '../types'
import { searchLibraryDocuments } from './globalSearch'

const folders: LibraryFolder[] = [
  { id: 'f-adm', name: 'Direito Administrativo' },
  { id: 'f-const', name: 'Direito Constitucional' },
]

const documents: SummaryDocument[] = [
  {
    id: 'doc-adm',
    title: 'Atos Administrativos',
    folderId: 'f-adm',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-26T10:00:00Z',
    blocks: [
      {
        id: 't1',
        kind: 'text',
        isTopic: true,
        content: 'Anulação e Revogação',
        createdAt: '2026-12-20T10:01:00Z',
        items: [
          {
            id: 'i1',
            kind: 'text',
            content: 'Súmula 473 do STF consagra o princípio da autotutela administrativa.',
            createdAt: '2026-12-20T10:02:00Z',
          },
        ],
      },
    ],
  },
  {
    id: 'doc-const',
    title: 'Controle de Constitucionalidade',
    folderId: 'f-const',
    createdAt: '2026-12-21T10:00:00Z',
    updatedAt: '2026-12-25T10:00:00Z',
    blocks: [
      {
        id: 'b1',
        kind: 'text',
        content: 'Ação Direta de Inconstitucionalidade exige pertinência temática para certos legitimados.',
        createdAt: '2026-12-21T10:01:00Z',
      },
    ],
  },
]

describe('searchLibraryDocuments', () => {
  it('matches accented content across all summaries using accent-insensitive queries', () => {
    const matches = searchLibraryDocuments(documents, folders, 'sumula 473')
    expect(matches).toHaveLength(1)
    expect(matches[0]).toMatchObject({
      documentId: 'doc-adm',
      documentTitle: 'Atos Administrativos',
      folderName: 'Direito Administrativo',
      kind: 'item',
      topicTitle: 'Anulação e Revogação',
    })
    expect(matches[0]?.snippet).toContain('Súmula 473')
  })

  it('finds matches in titles, topics, and standalone blocks', () => {
    const titleMatches = searchLibraryDocuments(documents, folders, 'constitucionalidade')
    expect(titleMatches.some((m) => m.kind === 'title' && m.documentId === 'doc-const')).toBe(true)

    const topicMatches = searchLibraryDocuments(documents, folders, 'revogacao')
    expect(topicMatches.some((m) => m.kind === 'topic' && m.documentId === 'doc-adm')).toBe(true)
  })
})
