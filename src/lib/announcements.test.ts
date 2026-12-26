// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest'

import {
  BUILTIN_RELEASE_ANNOUNCEMENTS,
  countUnreadAnnouncements,
  mergeAnnouncements,
  readSeenAnnouncementIds,
  writeSeenAnnouncementIds,
  type AnnouncementItem,
} from './announcements'

describe('announcements', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('includes automatic release announcement for v0.6.4 and orders pinned admin items first', () => {
    const adminPinned: AnnouncementItem = {
      id: 'admin-pinned-1',
      title: 'Comunicado importante aos alunos',
      body: 'Nova aula disponível no canal.',
      category: 'aviso',
      version: null,
      pinned: true,
      published: true,
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
      source: 'admin',
    }
    const adminDraft: AnnouncementItem = {
      ...adminPinned,
      id: 'admin-draft-1',
      pinned: false,
      published: false,
    }

    const merged = mergeAnnouncements([adminPinned, adminDraft], BUILTIN_RELEASE_ANNOUNCEMENTS)

    expect(merged[0]?.id).toBe('admin-pinned-1')
    expect(merged.some((item) => item.id === 'release-v0.6.4')).toBe(true)
    expect(merged.some((item) => item.id === 'admin-draft-1')).toBe(false)
  })

  it('tracks unread announcements and persists seen IDs in localStorage', () => {
    const items = mergeAnnouncements([], BUILTIN_RELEASE_ANNOUNCEMENTS)
    expect(countUnreadAnnouncements(items, readSeenAnnouncementIds())).toBe(items.length)

    writeSeenAnnouncementIds(items.map((item) => item.id))
    expect(countUnreadAnnouncements(items, readSeenAnnouncementIds())).toBe(0)
  })
})
