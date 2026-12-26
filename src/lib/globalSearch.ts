import type { LibraryFolder, SummaryDocument } from '../types'

export type GlobalSearchMatch = {
  id: string
  documentId: string
  documentTitle: string
  folderName: string | null
  kind: 'title' | 'topic' | 'item' | 'block' | 'caption'
  topicTitle: string | null
  snippet: string
  matchTerm: string
  updatedAt: string
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .trim()
}

function buildSnippet(text: string, normalizedQuery: string, maxLen = 140): string {
  const clean = text.replace(/\s+/gu, ' ').trim()
  if (clean.length <= maxLen) return clean
  const normalizedClean = normalizeSearchText(clean)
  const index = normalizedClean.indexOf(normalizedQuery)
  if (index < 0) return `${clean.slice(0, maxLen - 1)}…`
  const start = Math.max(0, index - 38)
  const end = Math.min(clean.length, start + maxLen)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < clean.length ? '…' : ''
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`
}

/**
 * Performs fast, accent-insensitive full-text search across every document title,
 * topic heading, nested topic item, standalone block, and image caption in the library.
 */
export function searchLibraryDocuments(
  documents: readonly SummaryDocument[],
  folders: readonly LibraryFolder[],
  rawQuery: string,
  maxResults = 40,
): GlobalSearchMatch[] {
  const query = normalizeSearchText(rawQuery)
  if (!query) return []

  const folderById = new Map(folders.map((folder) => [folder.id, folder.name]))
  const results: GlobalSearchMatch[] = []

  for (const doc of documents) {
    const folderName = doc.folderId ? folderById.get(doc.folderId) ?? null : null
    if (normalizeSearchText(doc.title).includes(query)) {
      results.push({
        id: `${doc.id}:title`,
        documentId: doc.id,
        documentTitle: doc.title,
        folderName,
        kind: 'title',
        topicTitle: null,
        snippet: doc.title,
        matchTerm: rawQuery.trim(),
        updatedAt: doc.updatedAt,
      })
      if (results.length >= maxResults) return results
    }

    for (const block of doc.blocks) {
      if (block.kind === 'image') {
        if (block.caption && normalizeSearchText(block.caption).includes(query)) {
          results.push({
            id: `${doc.id}:${block.id}:caption`,
            documentId: doc.id,
            documentTitle: doc.title,
            folderName,
            kind: 'caption',
            topicTitle: null,
            snippet: buildSnippet(block.caption, query),
            matchTerm: rawQuery.trim(),
            updatedAt: doc.updatedAt,
          })
          if (results.length >= maxResults) return results
        }
        continue
      }

      if (block.isTopic) {
        if (normalizeSearchText(block.content).includes(query)) {
          results.push({
            id: `${doc.id}:${block.id}:topic`,
            documentId: doc.id,
            documentTitle: doc.title,
            folderName,
            kind: 'topic',
            topicTitle: block.content,
            snippet: buildSnippet(block.content, query),
            matchTerm: rawQuery.trim(),
            updatedAt: doc.updatedAt,
          })
          if (results.length >= maxResults) return results
        }

        for (const item of block.items ?? []) {
          if (item.kind === 'image') {
            if (item.caption && normalizeSearchText(item.caption).includes(query)) {
              results.push({
                id: `${doc.id}:${block.id}:${item.id}:caption`,
                documentId: doc.id,
                documentTitle: doc.title,
                folderName,
                kind: 'caption',
                topicTitle: block.content,
                snippet: buildSnippet(item.caption, query),
                matchTerm: rawQuery.trim(),
                updatedAt: doc.updatedAt,
              })
              if (results.length >= maxResults) return results
            }
            continue
          }

          if (normalizeSearchText(item.content).includes(query)) {
            results.push({
              id: `${doc.id}:${block.id}:${item.id}`,
              documentId: doc.id,
              documentTitle: doc.title,
              folderName,
              kind: 'item',
              topicTitle: block.content,
              snippet: buildSnippet(item.content, query),
              matchTerm: rawQuery.trim(),
              updatedAt: doc.updatedAt,
            })
            if (results.length >= maxResults) return results
          }
        }
        continue
      }

      if (normalizeSearchText(block.content).includes(query)) {
        results.push({
          id: `${doc.id}:${block.id}`,
          documentId: doc.id,
          documentTitle: doc.title,
          folderName,
          kind: 'block',
          topicTitle: null,
          snippet: buildSnippet(block.content, query),
          matchTerm: rawQuery.trim(),
          updatedAt: doc.updatedAt,
        })
        if (results.length >= maxResults) return results
      }
    }
  }

  return results
}
