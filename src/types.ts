export type TopicContentItem =
  | {
      id: string
      kind: 'text'
      content: string
      html?: string
      createdAt: string
    }
  | {
      id: string
      kind: 'image'
      src: string
      width: number
      height: number
      caption?: string
      displayScale?: number
      rotation?: 0 | 90 | 180 | 270
      createdAt: string
    }

export type CaptureBlock =
  | {
      id: string
      kind: 'text'
      content: string
      html?: string
      isTopic?: boolean
      items?: TopicContentItem[]
      createdAt: string
    }
  | {
      id: string
      kind: 'image'
      src: string
      width: number
      height: number
      caption?: string
      displayScale?: number
      rotation?: 0 | 90 | 180 | 270
      createdAt: string
    }

export type SummaryDocument = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  blocks: CaptureBlock[]
  folderId?: string | null
}

export type LibraryFolder = { id: string; name: string }
export type LibraryState = { documents: SummaryDocument[]; folders: LibraryFolder[]; unreadableIds: string[] }
export type EditableBackup = { schemaVersion: number; exportedAt: string; documents: SummaryDocument[]; folders?: LibraryFolder[] }

export type ShortcutAction = 'text' | 'image' | 'topic' | 'undo'

export type ShortcutAlternatives = Record<ShortcutAction, string | null>

export type ShortcutSettings = {
  text: string
  image: string
  topic: string
  undo: string
  alternatives: ShortcutAlternatives
}

export type TopicStyle = 'numeric' | 'bullet' | 'nominal'

export type AppPreferences = {
  shortcuts: ShortcutSettings
  shortcutsEnabled: boolean
  topicStyle: TopicStyle
  zoom: 80 | 100 | 125
  showSidebar: boolean
  showInspector: boolean
  theme: 'light' | 'dark' | 'system'
  autoBackupEnabled?: boolean
  autoBackupIntervalHours?: number
  lastAutoBackupAt?: string
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'
