import { describe, expect, it } from 'vitest'
import { searchKey, describeBackupConflicts } from './library'

describe('library filtering', () => {
  it('matches accents without losing Portuguese casing', () => {
    expect(searchKey('Ação CONSTITUIÇÃO')).toBe('acao constituicao')
  })
  it('detects backup conflicts by id, never title', () => {
    const document = { id: 'one', title: 'Aula', createdAt: '', updatedAt: '', blocks: [] }
    expect(describeBackupConflicts([document], { schemaVersion: 1, exportedAt: '', documents: [{ ...document, title: 'Antigo' }, { ...document, id: 'two' }] })).toEqual([{ ...document, title: 'Antigo' }])
  })
})
