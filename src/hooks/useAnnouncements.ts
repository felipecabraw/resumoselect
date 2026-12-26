import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  BUILTIN_RELEASE_ANNOUNCEMENTS,
  countUnreadAnnouncements,
  fetchPublishedAnnouncements,
  mergeAnnouncements,
  readSeenAnnouncementIds,
  writeSeenAnnouncementIds,
  type AnnouncementItem,
} from '../lib/announcements'

export function useAnnouncements() {
  const [isOpen, setIsOpen] = useState(false)
  const [items, setItems] = useState<AnnouncementItem[]>(() =>
    mergeAnnouncements([], BUILTIN_RELEASE_ANNOUNCEMENTS),
  )
  const [loading, setLoading] = useState(false)
  const [seenIds, setSeenIds] = useState<Set<string>>(() => readSeenAnnouncementIds())
  const [openingUnreadIds, setOpeningUnreadIds] = useState<Set<string>>(() => new Set())

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const remote = await fetchPublishedAnnouncements(30)
      setItems(mergeAnnouncements(remote, BUILTIN_RELEASE_ANNOUNCEMENTS))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void fetchPublishedAnnouncements(30).then((remote) => {
      if (active) setItems(mergeAnnouncements(remote, BUILTIN_RELEASE_ANNOUNCEMENTS))
    })
    return () => {
      active = false
    }
  }, [])

  const unreadCount = useMemo(
    () => countUnreadAnnouncements(items, seenIds),
    [items, seenIds],
  )

  const open = useCallback(() => {
    const unread = new Set(items.filter((item) => !seenIds.has(item.id)).map((item) => item.id))
    setOpeningUnreadIds(unread)
    setIsOpen(true)
    const nextSeen = new Set([...seenIds, ...items.map((item) => item.id)])
    setSeenIds(nextSeen)
    writeSeenAnnouncementIds(nextSeen)
    void refresh()
  }, [items, refresh, seenIds])

  const close = useCallback(() => {
    setIsOpen(false)
  }, [])

  return {
    isOpen,
    items,
    loading,
    unreadCount,
    openingUnreadIds,
    open,
    close,
    refresh,
  }
}
