import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert } from 'lucide-react'
import { v7 as uuid } from 'uuid'

import { CaptureOverlay } from './components/CaptureOverlay'
import { AppMenu } from './components/AppMenu'
import { CommercialAccess } from './components/CommercialAccess'
import { DocumentEditor } from './components/DocumentEditor'
import { Inspector } from './components/Inspector'
import { Sidebar } from './components/Sidebar'
import { Toolbar } from './components/Toolbar'
import { TrashDialog } from './components/TrashDialog'
import { ShortcutRecorder } from './components/ShortcutRecorder'
import {
  type DeletedDocumentMetadata,
  type CapturedImage,
  type CapturedText,
  captureScreenshotRegion,
  captureSelectedText,
  isTauri,
  loadStoredDocuments,
  onDesktopEvent,
  openImageCaptureOverlay,
  playNativeCaptureSound,
  deleteStoredDocument,
  importDocumentsBackup,
  loadDocumentHistory,
  listDeletedDocuments,
  permanentlyDeleteDocument,
  runRecoverySnapshotBackup,
  exportDiagnosticReport,
  isLicenseAccessDenied,
  persistDocument,
  restoreDocumentHistory,
  restoreDeletedDocument,
  saveBinaryFile,
  setShortcutsEnabled,
} from './lib/desktop'
import { appendCapture, mergeSelectedTextBlocks, normalizeDocuments, undoLatestCapture } from './lib/documentModel'
import {
  CommercialAccessError,
  createCommercialAccessController,
  type CommercialAccessController,
  INITIAL_COMMERCIAL_ACCESS,
} from './lib/commercialAccess'
import { capabilitiesFor } from './lib/entitlement'
import {
  checkoutCanReconcile,
  PaymentService,
  type CheckoutUiState,
  type MonthlyCheckoutIntent,
  type PaymentPlan,
} from './lib/payments'
import {
  SubscriptionService,
  subscriptionSupersedesPendingCheckout,
  type SubscriptionSummary,
} from './lib/subscriptions'
import { buildFormattedHtml, mergeRichTextHtml, type TextFormat } from './lib/textFormatting'
import { normalizeTextFlow } from './lib/textNormalization'
import { completeGoogleAuth, hasPasswordRecoveryCallback, startGoogleAuth } from './lib/googleAuth'
import { buildWebAuthCallbackUrl, buildWebPortalUrl, resolveWebAppUrl } from './lib/webPortal'
import { playImageCapturedSound, playTextCapturedSound, playTopicCapturedSound, playUndoSound } from './lib/sounds'
import {
  clearPendingCheckoutId,
  loadLocalDocuments,
  loadLocalPreferences,
  loadPendingCheckoutId,
  saveLocalDocuments,
  saveLocalPreferences,
  savePendingCheckoutId,
} from './lib/storage'
import {
  checkForAppUpdate,
  type AvailableUpdate,
  type UpdateProgress,
  type UpdateStatus,
} from './lib/updater'
import { prepareForUpdate } from './lib/updateSafety'
import type { AppPreferences, CaptureBlock, SaveState, ShortcutAction, ShortcutSettings, SummaryDocument, TopicContentItem } from './types'
import './index.css'

async function playRequiredCaptureSound(kind: 'text' | 'image' | 'topic' | 'undo') {
  if (isTauri()) {
    try {
      await playNativeCaptureSound(kind)
      return
    } catch {
      // Fall back to WebAudio below.
    }
  }

  try {
    if (kind === 'text') {
      await playTextCapturedSound()
    } else if (kind === 'image') {
      await playImageCapturedSound()
    } else if (kind === 'topic') {
      await playTopicCapturedSound()
    } else {
      await playUndoSound()
    }
  } catch {
    await playNativeCaptureSound(kind).catch(() => undefined)
  }
}

const defaultPreferences: AppPreferences = {
  shortcuts: {
    text: 'Alt + A',
    image: 'Alt + S',
    topic: 'Alt + Q',
    undo: 'Alt + Z',
    alternatives: {
      text: 'Mouse: Middle',
      image: null,
      topic: null,
      undo: null,
    },
  },
  shortcutsEnabled: true,
  topicStyle: 'numeric',
  zoom: 100,
  showSidebar: true,
  showInspector: true,
  theme: 'system',
  autoBackupEnabled: true,
  autoBackupIntervalHours: 24,
}

type DocumentTemplate = 'blank' | 'study' | 'meeting' | 'legal'
type DeletedOperation =
  | { documentId: string; kind: 'block'; block: CaptureBlock; index: number }
  | { documentId: string; kind: 'item'; blockId: string; item: TopicContentItem; index: number }
type EditorHistory = {
  past: SummaryDocument[]
  future: SummaryDocument[]
}
type UpdateNotice = {
  tone: 'success' | 'info' | 'error'
  title: string
  message: string
}

const IDLE_CHECKOUT_STATE: CheckoutUiState = {
  plan: null,
  phase: 'idle',
  message: null,
}

function errorMessage(error: unknown, fallback: string) {
  if (typeof error === 'string' && error.trim()) return error
  if (error instanceof Error && error.message.trim()) return error.message
  return fallback
}

function safeExportName(title: string, extension: 'docx' | 'pdf') {
  const safeTitle = Array.from(title)
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/[.\s]+$/g, '')
    .trim() || 'Resumo'
  return `${safeTitle}.${extension}`
}

const templateTopics: Record<Exclude<DocumentTemplate, 'blank'>, string[]> = {
  study: ['Conceitos principais', 'Exemplos e aplicações', 'Pontos para revisar'],
  meeting: ['Objetivo', 'Decisões', 'Próximos passos'],
  legal: ['Contexto', 'Fundamentos', 'Pedidos e conclusão'],
}

function documentWordCount(document: SummaryDocument) {
  const text = document.blocks.flatMap((block) => block.kind === 'text' ? [block.content, ...(block.items ?? []).flatMap((item) => item.kind === 'text' ? [item.content] : [])] : []).join(' ')
  return text.trim() ? text.trim().split(/\s+/u).length : 0
}

function createDocument(template: DocumentTemplate = 'blank'): SummaryDocument {
  const now = new Date().toISOString()
  const topics = template === 'blank' ? [] : templateTopics[template]
  return {
    id: uuid(),
    title: `Resumo ${new Date().toLocaleDateString('pt-BR')}`,
    createdAt: now,
    updatedAt: now,
    blocks: topics.map((content) => ({ id: uuid(), kind: 'text' as const, content, isTopic: true, items: [], createdAt: now })),
  }
}

function App() {
  const [documents, setDocuments] = useState<SummaryDocument[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [shortcutsEnabled, setShortcutsEnabledState] = useState(false)
  const [status, setStatus] = useState('Pronto')
  const [isSelectingImage, setIsSelectingImage] = useState(false)
  const [preferences, setPreferences] = useState(defaultPreferences)
  const [previewTheme, setPreviewTheme] = useState<AppPreferences['theme'] | null>(null)
  const [isPreferencesOpen, setIsPreferencesOpen] = useState(false)
  const [infoDialog, setInfoDialog] = useState<'about' | 'help' | 'legal' | null>(null)
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null)
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false)
  const [isUpdateDialogOpen, setIsUpdateDialogOpen] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle')
  const [updateNotice, setUpdateNotice] = useState<UpdateNotice | null>(null)
  const [selectedItem, setSelectedItem] = useState<{ blockId: string; itemId?: string } | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [editorHistoryState, setEditorHistoryState] = useState({ canUndo: false, canRedo: false })
  const [isExporting, setIsExporting] = useState(false)
  const [isFinishOpen, setIsFinishOpen] = useState(false)
  const [isNewDocumentOpen, setIsNewDocumentOpen] = useState(false)
  const [deletedSnapshot, setDeletedSnapshot] = useState<DeletedOperation | null>(null)
  const [history, setHistory] = useState<SummaryDocument[] | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const [historyDocumentId, setHistoryDocumentId] = useState<string | null>(null)
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null)
  const [isHydrated, setIsHydrated] = useState(false)
  const [isTrashOpen, setIsTrashOpen] = useState(false)
  const [commercialAccess, setCommercialAccess] = useState(INITIAL_COMMERCIAL_ACCESS)
  const [isAccessOpen, setIsAccessOpen] = useState(false)
  const [isAccessBusy, setIsAccessBusy] = useState(false)
  const [isGoogleBusy, setIsGoogleBusy] = useState(false)
  const [checkoutState, setCheckoutState] = useState<CheckoutUiState>(IDLE_CHECKOUT_STATE)
  const [monthlyCheckoutIntent, setMonthlyCheckoutIntent] = useState<MonthlyCheckoutIntent | null>(null)
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null)
  const [isSubscriptionBusy, setIsSubscriptionBusy] = useState(false)
  const [pendingCheckoutId, setPendingCheckoutId] = useState<string | null>(() => loadPendingCheckoutId())
  const [accessMessage, setAccessMessage] = useState<string | null>(null)
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null)
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [trashItems, setTrashItems] = useState<DeletedDocumentMetadata[]>([])
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null)
  const [trashError, setTrashError] = useState<string | null>(null)
  const documentsRef = useRef<SummaryDocument[]>([])
  const savedSignaturesRef = useRef(new Map<string, string>())
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const closingRef = useRef(false)
  const selectionRequestRef = useRef(0)
  const shortcutsAutoStartRef = useRef(false)
  const shortcutOperationQueueRef = useRef<Promise<void>>(Promise.resolve())
  const shortcutRecordingRef = useRef(false)
  const checkoutGenerationRef = useRef(0)
  const pendingCheckoutAutoCheckedRef = useRef<string | null>(null)
  const commercialServiceRef = useRef<CommercialAccessController>(createCommercialAccessController())
  const paymentServiceRef = useRef(new PaymentService())
  const subscriptionServiceRef = useRef(new SubscriptionService())
  const commercialInitializationRef = useRef<ReturnType<CommercialAccessController['initialize']> | null>(null)
  const capabilitiesRef = useRef(commercialAccess.capabilities)
  const editorHistoryRef = useRef(new Map<string, EditorHistory>())

  const updatePendingCheckout = useCallback((orderId: string | null) => {
    setPendingCheckoutId(orderId)
    if (orderId) savePendingCheckoutId(orderId)
    else clearPendingCheckoutId()
  }, [])

  const refreshSubscription = useCallback(async (userId: string | null) => {
    if (!userId) {
      setSubscription(null)
      updatePendingCheckout(null)
      return null
    }
    const next = await subscriptionServiceRef.current.status()
    setSubscription(next)
    if (
      subscriptionSupersedesPendingCheckout(next)
      && checkoutState.plan !== 'annual'
    ) {
      checkoutGenerationRef.current += 1
      updatePendingCheckout(null)
      setMonthlyCheckoutIntent(null)
      setCheckoutState({
        plan: 'monthly',
        phase: 'approved',
        message: next?.lifecycle === 'cancellation_scheduled'
          ? 'A renovação foi cancelada e seu acesso permanece ativo até o fim do período pago.'
          : 'Sua assinatura mensal está confirmada.',
      })
    }
    return next
  }, [checkoutState.plan, updatePendingCheckout])

  const syncEditorHistoryState = useCallback((documentId: string | null) => {
    const history = documentId ? editorHistoryRef.current.get(documentId) : undefined
    setEditorHistoryState({
      canUndo: Boolean(history?.past.length),
      canRedo: Boolean(history?.future.length),
    })
  }, [])

  const enqueueSave = useCallback((task: () => Promise<void>) => {
    const queued = saveQueueRef.current.catch(() => undefined).then(task)
    saveQueueRef.current = queued
    return queued
  }, [])

  const enqueueShortcutOperation = useCallback((task: () => Promise<void>) => {
    const queued = shortcutOperationQueueRef.current.catch(() => undefined).then(task)
    shortcutOperationQueueRef.current = queued.catch(() => undefined)
    return queued
  }, [])

  const persistDocumentsQueued = useCallback(async (candidates: SummaryDocument[]) => {
    const uniqueDocuments = [...new Map(candidates.map((document) => [document.id, document])).values()]
    await enqueueSave(async () => {
      for (const document of uniqueDocuments) {
        if (savedSignaturesRef.current.get(document.id) === document.updatedAt) continue
        await persistDocument(document)
        savedSignaturesRef.current.set(document.id, document.updatedAt)
      }
    })
  }, [enqueueSave])

  const flushPendingDocuments = useCallback(async () => {
    await saveQueueRef.current.catch(() => undefined)
    const pending = documentsRef.current.filter((document) => savedSignaturesRef.current.get(document.id) !== document.updatedAt)
    if (!pending.length) return
    await persistDocumentsQueued(pending)
  }, [persistDocumentsQueued])

  const installUpdate = useCallback(async (update: AvailableUpdate) => {
    setIsInstallingUpdate(true)
    setUpdateStatus('downloading')
    setUpdateProgress({ phase: 'started', downloadedBytes: 0 })

    try {
      await prepareForUpdate({
        hasDocuments: documentsRef.current.length > 0,
        flush: flushPendingDocuments,
        backup: () => runRecoverySnapshotBackup(documentsRef.current),
      })
      await update.install((progress) => {
        setUpdateProgress(progress)
        if (progress.phase === 'finished') setUpdateStatus('ready')
      })
      setUpdateStatus('ready')
      setIsInstallingUpdate(false)
    } catch {
      setIsInstallingUpdate(false)
      setUpdateStatus('error')
      setUpdateProgress(null)
      setUpdateNotice({
        tone: 'error',
        title: 'Atualização não concluída',
        message: 'O aplicativo permanece aberto. Tente novamente pelo botão de atualização.',
      })
      setIsUpdateDialogOpen(true)
    }
  }, [flushPendingDocuments])

  const activeDocument = useMemo(
    () => documents.find((document) => document.id === activeId) ?? null,
    [activeId, documents],
  )
  const activeDocumentRef = useRef<SummaryDocument | null>(null)

  useEffect(() => {
    activeDocumentRef.current = activeDocument
  }, [activeDocument])

  useEffect(() => {
    syncEditorHistoryState(activeId)
  }, [activeId, syncEditorHistoryState])

  useEffect(() => {
    documentsRef.current = documents
  }, [documents])

  useEffect(() => {
    capabilitiesRef.current = commercialAccess.capabilities
    if (commercialAccess.capabilities.capture) return
    shortcutsAutoStartRef.current = false
    if (!shortcutsEnabled) return
    void setShortcutsEnabled(false, preferences.shortcuts)
      .catch(() => undefined)
      .finally(() => setShortcutsEnabledState(false))
  }, [commercialAccess.capabilities, preferences.shortcuts, shortcutsEnabled])

  useEffect(() => {
    let cancelled = false
    commercialInitializationRef.current ??= (async () => {
      const recoveryCallback = hasPasswordRecoveryCallback()
      const googleSession = await completeGoogleAuth()
      if (googleSession) {
        window.history.replaceState({}, document.title, window.location.pathname)
      }
      if (recoveryCallback) {
        setPasswordRecovery(true)
        setIsAccessOpen(true)
      }
      return commercialServiceRef.current.initialize()
    })()

    void commercialInitializationRef.current
      .then((access) => {
        if (cancelled) return
        setCommercialAccess(access)
        if (access.userId) void refreshSubscription(access.userId).catch(() => undefined)
        if (!access.capabilities.edit && access.errorCode === 'authentication_required') {
          setIsAccessOpen(true)
        }
      })
      .catch((error) => {
        if (cancelled) return
        setCommercialAccess({
          ...INITIAL_COMMERCIAL_ACCESS,
          state: 'offline_unverified',
          capabilities: capabilitiesRef.current,
          offline: true,
          errorCode: errorMessage(error, 'commercial_access_unavailable'),
        })
      })

    return () => {
      cancelled = true
    }
  }, [refreshSubscription])

  const handlePasswordResetRequest = useCallback(async (email: string) => {
    setIsAccessBusy(true)
    setAccessMessage(null)
    try {
      const redirectTo = buildWebAuthCallbackUrl(resolveWebAppUrl(import.meta.env.VITE_WEB_APP_URL))
      if (!redirectTo) {
        setAccessMessage('O portal web ainda não foi configurado para recuperar a senha.')
        return
      }
      await commercialServiceRef.current.requestPasswordReset(email, redirectTo)
      setAccessMessage('Se o e-mail estiver cadastrado, enviaremos instruções para recuperar sua conta.')
    } catch (error) {
      setAccessMessage(errorMessage(error, 'Não foi possível iniciar a recuperação da senha.'))
    } finally {
      setIsAccessBusy(false)
    }
  }, [])

  const handlePasswordUpdate = useCallback(async (password: string, confirmation: string) => {
    setIsAccessBusy(true)
    setAccessMessage(null)
    try {
      await commercialServiceRef.current.updatePassword(password, confirmation)
      const next = await commercialServiceRef.current.refresh()
      setCommercialAccess(next)
      setPasswordRecovery(false)
      setAccessMessage('Senha alterada com sucesso. Sua conta continua protegida.')
      if (next.userId) void refreshSubscription(next.userId).catch(() => undefined)
      if (next.capabilities.edit) setIsAccessOpen(false)
    } catch (error) {
      setAccessMessage(errorMessage(error, 'Não foi possível atualizar sua senha.'))
    } finally {
      setIsAccessBusy(false)
    }
  }, [refreshSubscription])

  const handleGoogleSignIn = useCallback(async () => {
    if (isGoogleBusy) return
    setIsGoogleBusy(true)
    setAccessMessage(null)
    try {
      await startGoogleAuth()
    } catch (error) {
      setAccessMessage(errorMessage(error, 'Não foi possível iniciar o login com Google.'))
      setIsGoogleBusy(false)
    }
  }, [isGoogleBusy])

  const handleOpenWebPortal = useCallback(async (route = 'conta') => {
    const url = buildWebPortalUrl(resolveWebAppUrl(import.meta.env.VITE_WEB_APP_URL), route)
    if (!url) {
      setAccessMessage('O portal web ainda não foi configurado para este instalador.')
      return
    }
    if (isTauri()) {
      const { openUrl } = await import('@tauri-apps/plugin-opener')
      await openUrl(url)
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [])

  const runAccessAction = useCallback(async (
    task: () => Promise<{
      access: typeof commercialAccess
      needsEmailConfirmation?: boolean
      confirmationEmail?: string | null
    } | typeof commercialAccess>,
  ) => {
    setIsAccessBusy(true)
    setAccessMessage(null)
    try {
      const result = await task()
      const next = 'access' in result ? result.access : result
      setCommercialAccess(next)
      if ('needsEmailConfirmation' in result && result.needsEmailConfirmation) {
        setConfirmationEmail(result.confirmationEmail ?? null)
        setAccessMessage('Digite o código de 6 dígitos enviado ao seu e-mail.')
      } else {
        setConfirmationEmail(null)
        if (!next.userId) {
          setSubscription(null)
          updatePendingCheckout(null)
        } else {
          void refreshSubscription(next.userId).catch(() => undefined)
        }
        setAccessMessage('Acesso atualizado com segurança.')
        if (next.capabilities.edit) setIsAccessOpen(false)
      }
    } catch (error) {
      const code = error instanceof CommercialAccessError ? error.code : null
      setAccessMessage(code === 'device_limit_reached'
        ? 'O limite de dois computadores ativos foi atingido.'
        : errorMessage(error, 'Não foi possível verificar o acesso.'))
    } finally {
      setIsAccessBusy(false)
    }
  }, [refreshSubscription, updatePendingCheckout])

  useEffect(() => {
    let cancelled = false

    async function hydrate() {
      let source: SummaryDocument[]
      try {
        source = isTauri() ? ((await loadStoredDocuments()) ?? []) : loadLocalDocuments()
      } catch {
        source = []
        setStatus('Não foi possível abrir o banco local. Seus dados não foram substituídos; restaure um backup ou consulte o diagnóstico.')
      }
      const stored = normalizeDocuments(source)
      const storedPreferences = loadLocalPreferences(defaultPreferences)
      if (cancelled) return

      setPreferences(storedPreferences)
      setDocuments(stored)
      savedSignaturesRef.current = new Map(stored.map((document) => [document.id, document.updatedAt]))
      setActiveId(stored[0]?.id ?? null)
      setSaveState('saved')
      setIsHydrated(true)
    }

    hydrate()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!isHydrated || !commercialAccess.capabilities.capture || shortcutsAutoStartRef.current) return
    shortcutsAutoStartRef.current = true

    if (!isTauri() || !preferences.shortcutsEnabled) {
      return
    }

    let cancelled = false
    void setShortcutsEnabled(true, preferences.shortcuts)
      .then(() => {
        if (!cancelled) setShortcutsEnabledState(true)
      })
      .catch((error) => {
        if (cancelled) return
        setShortcutsEnabledState(false)
        setStatus(errorMessage(error, 'Não foi possível ativar os atalhos automaticamente'))
      })

    return () => {
      cancelled = true
    }
  }, [
    commercialAccess.capabilities.capture,
    isHydrated,
    preferences.shortcuts,
    preferences.shortcutsEnabled,
  ])

  const checkUpdates = useCallback(async (silent = false) => {
    if (!silent) setUpdateNotice(null)
    setUpdateStatus('checking')
    try {
      const update = await checkForAppUpdate()
      setAvailableUpdate(update)
      if (!update) {
        setUpdateStatus('idle')
      }
      if (update) {
        setUpdateStatus('available')
        setUpdateNotice({
          tone: 'info',
          title: 'Atualização disponível',
          message: `A versão ${update.version} está pronta. Abra o controle de atualização para escolher quando baixar.`,
        })
      } else if (!silent) {
        setUpdateNotice({
          tone: 'success',
          title: 'Aplicativo atualizado',
          message: 'Você já está usando a versão mais recente.',
        })
      }
    } catch {
      setUpdateStatus('error')
      if (!silent) {
        setUpdateNotice({
          tone: 'error',
          title: 'Não foi possível verificar',
          message: 'Confira sua conexão e tente novamente.',
        })
      }
    }
  }, [])

  useEffect(() => {
    if (!updateNotice) return
    const timer = window.setTimeout(() => setUpdateNotice(null), 5600)
    return () => window.clearTimeout(timer)
  }, [updateNotice])

  useEffect(() => {
    const timer = window.setTimeout(() => { void checkUpdates(true) }, 2500)
    return () => window.clearTimeout(timer)
  }, [checkUpdates])

  useEffect(() => {
    if (!isHydrated) return
    if (!documents.length) {
      if (!isTauri()) saveLocalDocuments([])
      return
    }
    const changed = documents.filter((document) => savedSignaturesRef.current.get(document.id) !== document.updatedAt)
    if (!changed.length) return
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (!isTauri() && !saveLocalDocuments(documents)) throw new Error('O armazenamento local está cheio')
          await persistDocumentsQueued(changed)
          setSaveState('saved')
        } catch (error) {
          setSaveState('error')
          setStatus(`${errorMessage(error, 'Não foi possível salvar as alterações')}. Tente novamente ou faça um backup.`)
        }
      })()
    }, 500)
    return () => window.clearTimeout(timer)
  }, [documents, isHydrated, persistDocumentsQueued])

  useEffect(() => {
    const flushBeforeClose = () => {
      if (!isTauri()) saveLocalDocuments(documentsRef.current)
    }
    window.addEventListener('beforeunload', flushBeforeClose)
    return () => window.removeEventListener('beforeunload', flushBeforeClose)
  }, [])

  useEffect(() => {
    if (!isTauri()) return
    let unlisten: (() => void) | undefined
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested(async (event) => {
      if (closingRef.current) return
      event.preventDefault()
      closingRef.current = true
      setStatus('Salvando antes de fechar…')
      const appWindow = getCurrentWindow()
      try {
        await flushPendingDocuments()
        await appWindow.destroy()
      } catch (error) {
        setSaveState('error')
        const deniedByLicense = isLicenseAccessDenied(error)
        setStatus(deniedByLicense
          ? 'A licença não permite salvar. Criando snapshot de recuperação antes de fechar…'
          : 'O salvamento falhou. Criando snapshot de recuperação antes de fechar…')
        try {
          const recovery = await runRecoverySnapshotBackup(documentsRef.current)
          setStatus(`Snapshot de recuperação criado: ${recovery.fileName}. Fechando…`)
        } catch (snapshotError) {
          setStatus(`Não foi possível criar o snapshot de recuperação: ${errorMessage(snapshotError, 'erro desconhecido')}. O aplicativo será fechado mesmo assim.`)
        }
        await appWindow.destroy().catch(async () => {
          await appWindow.close()
        })
      }
    })).then((dispose) => { unlisten = dispose })
    return () => unlisten?.()
  }, [flushPendingDocuments])

  useEffect(() => {
    if (!isHydrated) return
    saveLocalPreferences(preferences)
  }, [isHydrated, preferences])

  useEffect(() => {
    if (!preferences.autoBackupEnabled || !isTauri()) return
    const hours = Math.max(1, preferences.autoBackupIntervalHours ?? 24)
    const parsedLast = preferences.lastAutoBackupAt ? new Date(preferences.lastAutoBackupAt).getTime() : 0
    const last = Number.isFinite(parsedLast) ? parsedLast : 0
    const delay = Math.max(5_000, hours * 3_600_000 - (Date.now() - last))
    const timer = window.setTimeout(() => {
      void runRecoverySnapshotBackup(documentsRef.current).then((result) => {
        setPreferences((current) => ({ ...current, lastAutoBackupAt: result.createdAt }))
        setStatus(`Backup automático concluído: ${result.fileName}`)
      }).catch(() => setStatus('Falha no backup automático'))
    }, delay)
    return () => window.clearTimeout(timer)
  }, [preferences.autoBackupEnabled, preferences.autoBackupIntervalHours, preferences.lastAutoBackupAt])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const selectedTheme = previewTheme ?? preferences.theme
      const resolved = selectedTheme === 'system' ? (media.matches ? 'dark' : 'light') : selectedTheme
      document.documentElement.dataset.theme = resolved
      document.documentElement.dataset.themePreference = selectedTheme
    }
    applyTheme()
    media.addEventListener('change', applyTheme)
    return () => media.removeEventListener('change', applyTheme)
  }, [preferences.theme, previewTheme])

  const updateDocument = useCallback((id: string, updater: (document: SummaryDocument) => SummaryDocument) => {
    if (!capabilitiesRef.current.edit) {
      setIsAccessOpen(true)
      setStatus('Entre em uma conta com acesso ativo para editar.')
      return
    }
    setSaveState('saving')
    const previous = documentsRef.current.find((document) => document.id === id)
    if (previous) {
      const history = editorHistoryRef.current.get(id) ?? { past: [], future: [] }
      history.past.push(structuredClone(previous))
      if (history.past.length > 100) history.past.shift()
      history.future = []
      editorHistoryRef.current.set(id, history)
      syncEditorHistoryState(id)
    }
    setDocuments((current) => current.map((document) => document.id === id
      ? { ...updater(document), updatedAt: new Date().toISOString() }
      : document))
  }, [syncEditorHistoryState])

  const appendBlock = useCallback(
    (block: CaptureBlock) => {
      if (!activeId) return
      if (activeDocumentRef.current?.id === activeId) {
        activeDocumentRef.current = {
          ...activeDocumentRef.current,
          ...appendCapture(activeDocumentRef.current, block),
        }
      }
      updateDocument(activeId, (document) => appendCapture(document, block))
    },
    [activeId, updateDocument],
  )

  const appendTextBlock = useCallback(
    (capture: string | CapturedText) => {
      const text = typeof capture === 'string' ? capture : capture.text
      const html = typeof capture === 'string' ? undefined : (capture.html ?? undefined)
      const content = normalizeTextFlow(text)
      if (!content) {
        setStatus('Nenhum texto encontrado na área de transferência ou seleção')
        return false
      }

      const now = new Date().toISOString()
      const currentDocument = activeDocumentRef.current
      const topicIndex = currentDocument?.blocks.findLastIndex((block) => block.kind === 'text' && block.isTopic) ?? -1
      const topicItem = { id: uuid(), kind: 'text' as const, content, html, createdAt: now }

      if (activeId && topicIndex >= 0) {
        if (currentDocument?.id === activeId) {
          activeDocumentRef.current = {
            ...currentDocument,
            blocks: currentDocument.blocks.map((block, index) =>
              index === topicIndex && block.kind === 'text'
                ? {
                    ...block,
                    items: [...(block.items ?? []), topicItem],
                  }
                : block,
            ),
          }
        }
        updateDocument(activeId, (document) => {
          return {
            ...document,
            blocks: document.blocks.map((block, index) =>
              index === topicIndex && block.kind === 'text'
                ? {
                    ...block,
                    items: [...(block.items ?? []), topicItem],
                  }
                : block,
            ),
          }
        })
        setStatus('Texto adicionado ao tópico')
        void playRequiredCaptureSound('text')
        return true
      }

      appendBlock({
        id: uuid(),
        kind: 'text',
        content,
        html,
        createdAt: now,
      })
      setStatus('Texto adicionado')
      void playRequiredCaptureSound('text')
      return true
    },
    [activeId, appendBlock, updateDocument],
  )

  const appendImageBlock = useCallback((image: CapturedImage) => {
    if (!activeId) return false
    const now = new Date().toISOString()
    const currentDocument = activeDocumentRef.current
    const topicIndex = currentDocument?.blocks.findLastIndex((block) => block.kind === 'text' && block.isTopic) ?? -1
    const item = { id: uuid(), kind: 'image' as const, src: image.dataUrl, width: image.width, height: image.height, createdAt: now }

    if (topicIndex >= 0) {
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.map((block, index) => index === topicIndex && block.kind === 'text'
          ? { ...block, items: [...(block.items ?? []), item] }
          : block),
      }))
      if (currentDocument?.id === activeId) {
        activeDocumentRef.current = {
          ...currentDocument,
          blocks: currentDocument.blocks.map((block, index) => index === topicIndex && block.kind === 'text'
            ? { ...block, items: [...(block.items ?? []), item] }
            : block),
        }
      }
      setStatus('Imagem adicionada ao tópico')
    } else {
      appendBlock({ ...item })
      setStatus('Imagem adicionada')
    }
    void playRequiredCaptureSound('image')
    return true
  }, [activeId, appendBlock, updateDocument])

  const appendTopicBlock = useCallback(
    (capture: string | CapturedText) => {
      if (!activeId || !activeDocument) return false
      const text = typeof capture === 'string' ? capture : capture.text
      const html = typeof capture === 'string' ? undefined : (capture.html ?? undefined)
      const content = normalizeTextFlow(text)
      if (!content) {
        setStatus('Nenhum texto encontrado para abrir tópico')
        return false
      }

      const topicNumber = activeDocument.blocks.filter((block) => block.kind === 'text' && block.isTopic).length + 1
      appendBlock({
        id: uuid(),
        kind: 'text',
        content,
        html: buildFormattedHtml(content, html, { bold: true }),
        isTopic: true,
        items: [],
        createdAt: new Date().toISOString(),
      })
      setStatus(`Topico ${topicNumber} aberto`)
      void playRequiredCaptureSound('topic')
      return true
    },
    [activeDocument, activeId, appendBlock],
  )

  const handleCreateTopic = useCallback(async () => {
    if (!capabilitiesRef.current.capture) {
      setIsAccessOpen(true)
      setStatus('Ative seu acesso para criar tópicos.')
      return
    }
    if (!activeId) return
    setStatus('Capturando texto do novo tópico')

    try {
      appendTopicBlock(await captureSelectedText())
    } catch {
      setStatus('Não foi possível abrir o tópico')
    }
  }, [activeId, appendTopicBlock])

  const handleCreateDocument = useCallback(async (template: DocumentTemplate = 'blank') => {
    if (!capabilitiesRef.current.create) {
      setIsAccessOpen(true)
      setStatus('Entre em uma conta com acesso ativo para criar documentos.')
      return
    }
    if (activeDocumentRef.current) await persistDocumentsQueued([activeDocumentRef.current]).catch(() => undefined)
    const document = createDocument(template)
    setDocuments((current) => [document, ...current])
    setActiveId(document.id)
    setStatus(shortcutsEnabled ? 'Documento criado; atalhos ativos' : 'Documento criado')
    setIsNewDocumentOpen(false)
  }, [persistDocumentsQueued, shortcutsEnabled])

  const handleSelectDocument = useCallback(
    async (documentId: string) => {
      const request = ++selectionRequestRef.current
      if (activeDocumentRef.current && activeDocumentRef.current.id !== documentId) {
        await persistDocumentsQueued([activeDocumentRef.current]).catch(() => undefined)
      }
      if (request !== selectionRequestRef.current) return
      setActiveId(documentId)
      setSelectedItem(null)
      setDeletedSnapshot(null)
      setIsHistoryOpen(false)
    },
    [persistDocumentsQueued],
  )

  const handleToggleShortcuts = useCallback(async () => {
    if (!capabilitiesRef.current.capture) {
      setIsAccessOpen(true)
      setStatus('Ative seu acesso para usar os atalhos de captura.')
      return
    }
    const next = !shortcutsEnabled
    try {
      await setShortcutsEnabled(next, preferences.shortcuts)
      setShortcutsEnabledState(next)
      setPreferences((current) => ({ ...current, shortcutsEnabled: next }))
      setStatus(next ? 'Atalhos ativados' : 'Atalhos pausados')
    } catch (error) {
      setStatus(errorMessage(error, next ? 'Não foi possível ativar os atalhos' : 'Não foi possível pausar os atalhos'))
    }
  }, [preferences.shortcuts, shortcutsEnabled])

  const handleShortcutRecordingChange = useCallback(
    (recording: boolean) => {
      if (shortcutRecordingRef.current === recording) return
      shortcutRecordingRef.current = recording
      if (!isTauri() || !shortcutsEnabled) return

      void enqueueShortcutOperation(() => setShortcutsEnabled(!recording, preferences.shortcuts)).catch(() => undefined)
    },
    [enqueueShortcutOperation, preferences.shortcuts, shortcutsEnabled],
  )

  const handleSavePreferences = useCallback(
    async (next: AppPreferences) => {
      try {
        shortcutRecordingRef.current = false
        await enqueueShortcutOperation(async () => {
          if (next.shortcutsEnabled && capabilitiesRef.current.capture) {
            await setShortcutsEnabled(true, next.shortcuts)
          } else if (isTauri()) {
            await setShortcutsEnabled(false, next.shortcuts)
          }
        })
        setShortcutsEnabledState(Boolean(isTauri() && next.shortcutsEnabled && capabilitiesRef.current.capture))
        setPreferences(next)
        setStatus('Preferências atualizadas')
        return true
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Não foi possível registrar os atalhos')
        return false
      }
    },
    [enqueueShortcutOperation],
  )

  const handleCaptureText = useCallback(async () => {
    if (!capabilitiesRef.current.capture) {
      setIsAccessOpen(true)
      setStatus('Ative seu acesso para capturar textos.')
      return
    }
    if (!activeId) return
    setStatus('Capturando texto selecionado')

    try {
      appendTextBlock(await captureSelectedText())
    } catch {
      setStatus('Não foi possível capturar o texto')
    }
  }, [activeId, appendTextBlock])

  const handleCaptureImage = useCallback(() => {
    if (!capabilitiesRef.current.capture) {
      setIsAccessOpen(true)
      setStatus('Ative seu acesso para capturar imagens.')
      return
    }
    if (!activeId) return

    if (isTauri()) {
      openImageCaptureOverlay()
        .then(() => {
          setStatus('Selecione uma área da tela')
        })
        .catch(() => {
          setStatus('Não foi possível abrir a captura de imagem')
        })
      return
    }

    setIsSelectingImage(true)
    setStatus('Selecione uma área da tela')
  }, [activeId])

  const handleImageRegion = useCallback(
    async (region: { x: number; y: number; width: number; height: number }) => {
      if (!capabilitiesRef.current.capture) {
        setIsSelectingImage(false)
        setIsAccessOpen(true)
        return
      }
      setIsSelectingImage(false)
      setStatus('Capturando imagem')

      try {
        const image = await captureScreenshotRegion(region)
        appendImageBlock(image)
      } catch {
        setStatus('A captura de imagem exige o aplicativo desktop')
      }
    },
    [appendImageBlock],
  )

  const handleUndo = useCallback(() => {
    if (!capabilitiesRef.current.delete) {
      setIsAccessOpen(true)
      return
    }
    if (!activeId) return
    const current = activeDocumentRef.current
    if (!current || current.id !== activeId) return
    const undone = undoLatestCapture(current)
    if (undone === current) {
      setStatus('Não há capturas para desfazer')
      return
    }
    activeDocumentRef.current = undone
    updateDocument(activeId, () => undone)
    void playRequiredCaptureSound('undo')
    setStatus('Último bloco removido')
  }, [activeId, updateDocument])

  const handleEditorHistory = useCallback((direction: 'undo' | 'redo') => {
    if (!capabilitiesRef.current.edit) {
      setIsAccessOpen(true)
      return
    }
    if (!activeId) return
    const current = activeDocumentRef.current
    if (!current || current.id !== activeId) return
    const history = editorHistoryRef.current.get(activeId)
    if (!history) {
      setStatus(direction === 'undo' ? 'Não há edição para desfazer' : 'Não há edição para refazer')
      return
    }

    const target = direction === 'undo' ? history.past.pop() : history.future.pop()
    if (!target) {
      setStatus(direction === 'undo' ? 'Não há edição para desfazer' : 'Não há edição para refazer')
      return
    }

    if (direction === 'undo') history.future.push(structuredClone(current))
    else history.past.push(structuredClone(current))
    editorHistoryRef.current.set(activeId, history)
    syncEditorHistoryState(activeId)

    const next = { ...target, updatedAt: new Date().toISOString() }
    activeDocumentRef.current = next
    setSaveState('saving')
    setDocuments((currentDocuments) => currentDocuments.map((document) => document.id === activeId ? next : document))
    setStatus(direction === 'undo' ? 'Edição desfeita' : 'Edição refeita')
  }, [activeId, syncEditorHistoryState])

  const handleUpdateBlock = useCallback(
    (blockId: string, content: string, richHtml?: string) => {
      if (!activeId) return
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.map((block) =>
          block.id === blockId && block.kind === 'text'
            ? {
                ...block,
                content,
                html: richHtml !== undefined
                  ? richHtml
                  : block.isTopic
                    ? buildFormattedHtml(content, block.html, { bold: true })
                    : block.html ? buildFormattedHtml(content, block.html, {}) : undefined,
              }
            : block,
        ),
      }))
    },
    [activeId, updateDocument],
  )

  const handleUpdateTopicItem = useCallback(
    (blockId: string, itemId: string, content: string, richHtml?: string) => {
      if (!activeId) return
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.map((block) =>
          block.id === blockId && block.kind === 'text' && block.isTopic
            ? {
                ...block,
                  items: (block.items ?? []).map((item) =>
                    item.id === itemId && item.kind === 'text'
                      ? {
                          ...item,
                          content,
                          html: richHtml !== undefined
                            ? richHtml
                            : item.html ? buildFormattedHtml(content, item.html, {}) : undefined,
                        }
                      : item,
                ),
              }
            : block,
        ),
      }))
    },
    [activeId, updateDocument],
  )

  const handleDeleteTopicItem = useCallback(
    (blockId: string, itemId: string) => {
      if (!capabilitiesRef.current.delete) {
        setIsAccessOpen(true)
        return
      }
      if (!activeId) return
      if (activeDocumentRef.current?.id === activeId) {
        const parent = activeDocumentRef.current.blocks.find((block) => block.id === blockId)
        if (parent?.kind === 'text') {
          const index = (parent.items ?? []).findIndex((item) => item.id === itemId)
          const item = parent.items?.[index]
          if (item && index >= 0) setDeletedSnapshot({ documentId: activeId, kind: 'item', blockId, item: structuredClone(item), index })
        }
      }
      if (activeDocumentRef.current?.id === activeId) {
        activeDocumentRef.current = {
          ...activeDocumentRef.current,
          blocks: activeDocumentRef.current.blocks.map((block) =>
            block.id === blockId && block.kind === 'text' && block.isTopic
              ? {
                  ...block,
                  items: (block.items ?? []).filter((item) => item.id !== itemId),
                }
              : block,
          ),
        }
      }
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.map((block) =>
          block.id === blockId && block.kind === 'text' && block.isTopic
            ? {
                ...block,
                items: (block.items ?? []).filter((item) => item.id !== itemId),
              }
            : block,
        ),
      }))
      setStatus('Item movido para a lixeira. Você pode desfazer esta ação.')
    },
    [activeId, updateDocument],
  )

  const handleMoveTopicItem = useCallback(
    (blockId: string, itemId: string, direction: -1 | 1) => {
      if (!activeId) return
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.map((block) => {
          if (block.id !== blockId || block.kind !== 'text' || !block.isTopic) return block
          const items = [...(block.items ?? [])]
          const index = items.findIndex((item) => item.id === itemId)
          const nextIndex = index + direction
          if (index < 0 || nextIndex < 0 || nextIndex >= items.length) return block
          const [item] = items.splice(index, 1)
          items.splice(nextIndex, 0, item)
          return { ...block, items }
        }),
      }))
    },
    [activeId, updateDocument],
  )

  const handleMoveTopicItemToIndex = useCallback((blockId: string, itemId: string, targetIndex: number) => {
    if (!activeId) return
    updateDocument(activeId, (document) => ({ ...document, blocks: document.blocks.map((block) => {
      if (block.id !== blockId || block.kind !== 'text' || !block.isTopic) return block
      const items = [...(block.items ?? [])]
      const sourceIndex = items.findIndex((item) => item.id === itemId)
      if (sourceIndex < 0 || sourceIndex === targetIndex) return block
      const [item] = items.splice(sourceIndex, 1)
      items.splice(Math.max(0, Math.min(targetIndex, items.length)), 0, item)
      return { ...block, items }
    }) }))
  }, [activeId, updateDocument])

  const handleFormatTopicItem = useCallback((blockId: string, itemId: string, format: TextFormat) => {
    if (!activeId) return
    updateDocument(activeId, (document) => ({ ...document, blocks: document.blocks.map((block) => {
      if (block.id !== blockId || block.kind !== 'text') return block
      return { ...block, items: (block.items ?? []).map((item) => {
        if (item.id !== itemId || item.kind !== 'text') return item
        return { ...item, html: buildFormattedHtml(item.content, item.html, format) }
      }) }
    }) }))
  }, [activeId, updateDocument])

  const handleUpdateImage = useCallback((blockId: string, itemId: string | undefined, patch: { src?: string; width?: number; height?: number; caption?: string; displayScale?: number; rotation?: 0 | 90 | 180 | 270 }) => {
    if (!activeId) return
    updateDocument(activeId, (document) => ({ ...document, blocks: document.blocks.map((block) => {
      if (block.id !== blockId) return block
      if (!itemId && block.kind === 'image') return { ...block, ...patch }
      if (block.kind !== 'text') return block
      return { ...block, items: (block.items ?? []).map((item) => item.id === itemId && item.kind === 'image' ? { ...item, ...patch } : item) }
    }) }))
  }, [activeId, updateDocument])

  const handleRecognizeImage = useCallback(async (blockId: string, itemId: string | undefined, src: string) => {
    if (!activeId) return
    setStatus('OCR: preparando imagem…')
    try {
      const { recognizeImageText } = await import('./lib/ocr')
      const text = (await recognizeImageText(src, (progress) => setStatus(`OCR: ${Math.round(progress)}%`))).trim()
      if (!text) { setStatus('OCR não encontrou texto'); return }
      const createdAt = new Date().toISOString()
      updateDocument(activeId, (document) => ({ ...document, blocks: document.blocks.flatMap((block) => {
        if (block.id !== blockId) return [block]
        if (itemId && block.kind === 'text') {
          const items = [...(block.items ?? [])]
          const index = items.findIndex((item) => item.id === itemId)
          items.splice(index + 1, 0, { id: uuid(), kind: 'text', content: text, createdAt })
          return [{ ...block, items }]
        }
        return [block, { id: uuid(), kind: 'text' as const, content: text, createdAt }]
      }) }))
      setStatus('Texto reconhecido e inserido após a imagem')
    } catch {
      setStatus('Não foi possível reconhecer o texto da imagem')
    }
  }, [activeId, updateDocument])

  const handleFormatBlock = useCallback(
    (blockId: string, format: TextFormat) => {
      if (!activeId) return
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.map((block) => {
          if (block.id !== blockId || block.kind !== 'text') return block

          return {
            ...block,
            html: buildFormattedHtml(block.content, block.html, format),
          }
        }),
      }))
      setStatus('Formatação aplicada ao bloco')
    },
    [activeId, updateDocument],
  )

  const handleMergeBlocks = useCallback(
    (blockIds: string[]) => {
      if (!activeId) return false
      const current = activeDocumentRef.current
      if (!current || current.id !== activeId) return false

      const merged = mergeSelectedTextBlocks(current, blockIds)
      if (!merged) {
        setStatus('Selecione dois ou mais blocos de texto consecutivos para mesclar.')
        return false
      }

      activeDocumentRef.current = merged
      updateDocument(activeId, () => merged)
      setSelectedItem(null)
      setStatus(`${blockIds.length} blocos mesclados na ordem do documento`)
      return true
    },
    [activeId, updateDocument],
  )

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      if (!capabilitiesRef.current.delete) {
        setIsAccessOpen(true)
        return
      }
      if (!activeId) return
      if (activeDocumentRef.current?.id === activeId) {
        const index = activeDocumentRef.current.blocks.findIndex((block) => block.id === blockId)
        const block = activeDocumentRef.current.blocks[index]
        if (block && index >= 0) setDeletedSnapshot({ documentId: activeId, kind: 'block', block: structuredClone(block), index })
        activeDocumentRef.current = { ...activeDocumentRef.current, blocks: activeDocumentRef.current.blocks.filter((candidate) => candidate.id !== blockId) }
      }
      updateDocument(activeId, (document) => ({
        ...document,
        blocks: document.blocks.filter((block) => block.id !== blockId),
      }))
      setStatus('Bloco movido para a lixeira. Você pode desfazer esta ação.')
    },
    [activeId, updateDocument],
  )

  const handleRestoreDeleted = useCallback(() => {
    if (!capabilitiesRef.current.restore) {
      setIsAccessOpen(true)
      return
    }
    if (!deletedSnapshot) return
    if (activeId !== deletedSnapshot.documentId) {
      setStatus('Abra o documento original para restaurar este conteúdo')
      return
    }
    setDocuments((current) => current.map((document) => {
      if (document.id !== deletedSnapshot.documentId) return document
      let restored: SummaryDocument
      if (deletedSnapshot.kind === 'block') {
        const blocks = [...document.blocks]
        blocks.splice(deletedSnapshot.index, 0, deletedSnapshot.block)
        restored = { ...document, blocks, updatedAt: new Date().toISOString() }
      } else {
        restored = { ...document, updatedAt: new Date().toISOString(), blocks: document.blocks.map((block) => {
          if (block.id !== deletedSnapshot.blockId || block.kind !== 'text') return block
          const items = [...(block.items ?? [])]
          items.splice(deletedSnapshot.index, 0, deletedSnapshot.item)
          return { ...block, items }
        }) }
      }
      activeDocumentRef.current = restored
      return restored
    }))
    setDeletedSnapshot(null)
    setStatus('Conteúdo restaurado')
  }, [activeId, deletedSnapshot])

  const handleRenameDocument = useCallback(
    async (documentId: string, title: string) => {
      if (!capabilitiesRef.current.edit) {
        setIsAccessOpen(true)
        return
      }
      updateDocument(documentId, (document) => ({ ...document, title }))
      setStatus('Documento renomeado')
    },
    [updateDocument],
  )

  const handleDeleteDocument = useCallback(
    async (documentId: string) => {
      if (!capabilitiesRef.current.delete) {
        setIsAccessOpen(true)
        return
      }
      try {
        await flushPendingDocuments()
        await deleteStoredDocument(documentId)
      } catch {
        setStatus('Não foi possível apagar o documento. Nenhum dado foi removido.')
        return
      }
      setDocuments((current) => {
        const next = current.filter((document) => document.id !== documentId)
        if (activeId === documentId) {
          setActiveId(next[0]?.id ?? null)
        }
        return next
      })
      setStatus('Documento removido dos recentes')
    },
    [activeId, flushPendingDocuments],
  )

  const handleOpenTrash = useCallback(async () => {
    setIsTrashOpen(true)
    setTrashError(null)
    try {
      setTrashItems(await listDeletedDocuments())
    } catch (error) {
      setTrashError(error instanceof Error ? error.message : 'Não foi possível abrir a lixeira.')
    }
  }, [])

  const handleRestoreTrashedDocument = useCallback(async (documentId: string) => {
    if (!capabilitiesRef.current.restore) {
      setIsAccessOpen(true)
      return
    }
    setTrashBusyId(documentId)
    setTrashError(null)
    try {
      const restored = normalizeDocuments([await restoreDeletedDocument(documentId)])[0]
      if (!restored) throw new Error('O documento restaurado é inválido.')
      setDocuments((current) => [restored, ...current.filter((document) => document.id !== restored.id)])
      documentsRef.current = [restored, ...documentsRef.current.filter((document) => document.id !== restored.id)]
      savedSignaturesRef.current.set(restored.id, restored.updatedAt)
      setTrashItems((current) => current.filter((item) => item.id !== documentId))
      setActiveId(restored.id)
      setStatus('Documento restaurado da lixeira')
    } catch (error) {
      setTrashError(error instanceof Error ? error.message : 'Não foi possível restaurar o documento.')
    } finally {
      setTrashBusyId(null)
    }
  }, [])

  const handlePermanentlyDeleteDocument = useCallback(async (documentId: string) => {
    if (!capabilitiesRef.current.delete) {
      setIsAccessOpen(true)
      return
    }
    setTrashBusyId(documentId)
    setTrashError(null)
    try {
      await permanentlyDeleteDocument(documentId)
      setTrashItems((current) => current.filter((item) => item.id !== documentId))
      setStatus('Documento excluído definitivamente')
    } catch (error) {
      setTrashError(error instanceof Error ? error.message : 'Não foi possível excluir o documento definitivamente.')
    } finally {
      setTrashBusyId(null)
    }
  }, [])

  const handleMoveBlock = useCallback(
    (blockId: string, direction: -1 | 1) => {
      if (!activeId) return
      updateDocument(activeId, (document) => {
        const index = document.blocks.findIndex((block) => block.id === blockId)
        const nextIndex = index + direction
        if (index < 0 || nextIndex < 0 || nextIndex >= document.blocks.length) return document

        const blocks = [...document.blocks]
        const [block] = blocks.splice(index, 1)
        blocks.splice(nextIndex, 0, block)
        return { ...document, blocks }
      })
    },
    [activeId, updateDocument],
  )

  const handleMoveBlockToIndex = useCallback((blockId: string, targetIndex: number) => {
    if (!activeId) return
    updateDocument(activeId, (document) => {
      const blocks = [...document.blocks]
      const sourceIndex = blocks.findIndex((block) => block.id === blockId)
      if (sourceIndex < 0 || sourceIndex === targetIndex) return document
      const [block] = blocks.splice(sourceIndex, 1)
      blocks.splice(Math.max(0, Math.min(targetIndex, blocks.length)), 0, block)
      return { ...document, blocks }
    })
  }, [activeId, updateDocument])

  const handleMergeWithPrevious = useCallback((blockId: string) => {
    if (!activeId) return false
    const current = activeDocumentRef.current
    if (!current || current.id !== activeId) return false
    const index = current.blocks.findIndex((block) => block.id === blockId)
    const previous = current.blocks[index - 1]
    const selected = current.blocks[index]
    if (index <= 0 || previous?.kind !== 'text' || previous.isTopic || selected?.kind !== 'text' || selected.isTopic) {
      setStatus('Só é possível mesclar uma cópia de texto com o bloco de texto acima.')
      return false
    }
    const merged = mergeSelectedTextBlocks(current, [previous.id, selected.id])
    if (!merged) {
      setStatus('Não foi possível mesclar esta cópia com o texto acima.')
      return false
    }
    activeDocumentRef.current = merged
    updateDocument(activeId, () => merged)
    setSelectedItem(null)
    setStatus('Cópia mesclada com o texto acima')
    return true
  }, [activeId, updateDocument])

  const handleMergeTopicItemWithPrevious = useCallback((blockId: string, itemId: string) => {
    if (!activeId) return false
    const current = activeDocumentRef.current
    if (!current || current.id !== activeId) return false
    const parent = current.blocks.find((block) => block.id === blockId)
    if (!parent || parent.kind !== 'text' || !parent.isTopic) {
      setStatus('Só é possível mesclar uma cópia dentro de um tópico.')
      return false
    }

    const items = [...(parent.items ?? [])]
    const index = items.findIndex((item) => item.id === itemId)
    const previous = items[index - 1]
    const selected = items[index]
    if (index <= 0 || previous?.kind !== 'text' || selected?.kind !== 'text') {
      setStatus('Só é possível mesclar uma cópia de texto com o item acima.')
      return false
    }

    const content = `${previous.content}\n\n${selected.content}`
    const mergedItem: TopicContentItem = {
      ...previous,
      content,
      html: mergeRichTextHtml([
        { content: previous.content, html: previous.html },
        { content: selected.content, html: selected.html },
      ]),
    }
    items.splice(index - 1, 2, mergedItem)
    const merged = {
      ...current,
      blocks: current.blocks.map((block) => block.id === blockId && block.kind === 'text' && block.isTopic
        ? { ...block, items }
        : block),
    }
    activeDocumentRef.current = merged
    updateDocument(activeId, () => merged)
    setSelectedItem(null)
    setStatus('Cópia mesclada com o texto acima')
    return true
  }, [activeId, updateDocument])

  const handleExportDocx = useCallback(async () => {
    if (!activeDocument || isExporting) return
    setIsExporting(true)
    setStatus('Finalizando DOCX…')
    try {
      let exportedFromMemory = false
      try {
        await persistDocumentsQueued([activeDocument])
      } catch (error) {
        if (!isLicenseAccessDenied(error)) throw error
        exportedFromMemory = true
      }
      const { createDocxBytes } = await import('./lib/exporters')
      const bytes = await createDocxBytes(activeDocument, preferences.topicStyle)
      const saved = await saveBinaryFile(bytes, safeExportName(activeDocument.title, 'docx'), ['docx'])
      if (!saved) { setStatus('Exportação cancelada'); return }
      setStatus(exportedFromMemory
        ? 'DOCX salvo com as alterações em memória; a licença não permitiu gravá-las no histórico local.'
        : 'DOCX salvo com sucesso')
    } catch (error) {
      setStatus(`Falha ao exportar DOCX: ${errorMessage(error, 'erro desconhecido')}`)
    } finally {
      setIsExporting(false)
    }
  }, [activeDocument, isExporting, persistDocumentsQueued, preferences.topicStyle])

  const handleExportPdf = useCallback(async () => {
    if (!activeDocument || isExporting) return
    setIsExporting(true)
    setStatus('Finalizando PDF…')
    try {
      let exportedFromMemory = false
      try {
        await persistDocumentsQueued([activeDocument])
      } catch (error) {
        if (!isLicenseAccessDenied(error)) throw error
        exportedFromMemory = true
      }
      const { createPdfBytes } = await import('./lib/exporters')
      const bytes = await createPdfBytes(activeDocument, preferences.topicStyle)
      const saved = await saveBinaryFile(bytes, safeExportName(activeDocument.title, 'pdf'), ['pdf'])
      if (!saved) { setStatus('Exportação cancelada'); return }
      setStatus(exportedFromMemory
        ? 'PDF salvo com as alterações em memória; a licença não permitiu gravá-las no histórico local.'
        : 'PDF salvo com sucesso')
    } catch (error) {
      setStatus(`Falha ao exportar PDF: ${errorMessage(error, 'erro desconhecido')}`)
    } finally {
      setIsExporting(false)
    }
  }, [activeDocument, isExporting, persistDocumentsQueued, preferences.topicStyle])

  useEffect(() => {
    const offText = onDesktopEvent('capture-text-request', handleCaptureText)
    const offTextCaptured = onDesktopEvent<CapturedText>('text-captured', (text) => {
      if (!activeId || !capabilitiesRef.current.capture) return
      appendTextBlock(text)
    })
    const offTextFailed = onDesktopEvent<string>('text-capture-failed', () => {
      setStatus('Não foi possível capturar o texto')
    })
    const offMiddleMouseFailed = onDesktopEvent<string>('middle-mouse-capture-failed', (error) => {
      setStatus(error || 'A captura pela rodinha do mouse não pôde ser ativada')
    })
    const offImageCaptured = onDesktopEvent<CapturedImage>('image-captured', (image) => {
      if (!capabilitiesRef.current.capture) return
      appendImageBlock(image)
    })
    const offImageCancelled = onDesktopEvent('image-capture-cancelled', () => {
      setStatus('Captura de imagem cancelada')
    })
    const offImageFailed = onDesktopEvent<string>('image-capture-failed', (error) => {
      setStatus(error || 'Não foi possível capturar a imagem')
    })
    const offTopicCaptured = onDesktopEvent<CapturedText>('topic-captured', (text) => {
      if (!activeId || !capabilitiesRef.current.capture) return
      appendTopicBlock(text)
    })
    const offUndo = onDesktopEvent('undo-request', handleUndo)
    const offLicenseDenied = onDesktopEvent<string>('license-access-denied', () => {
      setCommercialAccess((current) => ({
        ...current,
        state: 'expired',
        capabilities: capabilitiesFor('expired'),
        errorCode: 'license_access_denied',
      }))
      setIsAccessOpen(true)
      setStatus('O acesso de edição expirou. Leitura, backup e exportação continuam disponíveis.')
    })

    return () => {
      offText()
      offTextCaptured()
      offTextFailed()
      offMiddleMouseFailed()
      offImageCaptured()
      offImageCancelled()
      offImageFailed()
      offTopicCaptured()
      offUndo()
      offLicenseDenied()
    }
  }, [activeId, appendImageBlock, appendTextBlock, appendTopicBlock, handleCaptureText, handleUndo])

  const toggleFullscreen = async () => {
    if (!isTauri()) return
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const window = getCurrentWindow()
    await window.setFullscreen(!(await window.isFullscreen()))
  }

  const handleBackup = async () => {
    setStatus('Criando snapshot de recuperação…')
    try {
      const recovery = await runRecoverySnapshotBackup(documentsRef.current)
      setStatus(`Snapshot de recuperação criado: ${recovery.fileName}`)
    } catch (error) {
      setStatus(error instanceof Error ? `Falha no backup: ${error.message}` : 'Não foi possível criar o backup')
    }
  }

  const handleRestoreBackup = async () => {
    if (!capabilitiesRef.current.import) {
      setIsAccessOpen(true)
      setStatus('Ative seu acesso para restaurar backups.')
      return
    }
    setStatus('Lendo backup…')
    try {
      const restored = await importDocumentsBackup()
      if (!restored) { setStatus('Restauração cancelada'); return }
      const normalized = normalizeDocuments(restored)
      setDocuments(normalized)
      setActiveId(normalized[0]?.id ?? null)
      setSelectedItem(null)
      setDeletedSnapshot(null)
      setHistory(null)
      setIsHistoryOpen(false)
      setHistoryDocumentId(null)
      savedSignaturesRef.current = new Map(normalized.map((document) => [document.id, document.updatedAt]))
      setStatus(`${normalized.length} documento(s) restaurado(s)`)
    } catch (error) {
      setStatus(error instanceof Error ? `Backup inválido: ${error.message}` : 'Não foi possível restaurar o backup')
    }
  }

  const handleExportDiagnostic = async () => {
    setStatus('Preparando diagnóstico…')
    try {
      const saved = await exportDiagnosticReport()
      setStatus(saved ? 'Diagnóstico salvo sem conteúdo dos documentos' : 'Diagnóstico cancelado')
    } catch {
      setStatus('Não foi possível exportar o diagnóstico')
    }
  }

  const handleOpenHistory = async () => {
    if (!activeDocument) return
    setStatus('Carregando histórico…')
    try {
      setHistory(await loadDocumentHistory(activeDocument.id))
      setHistoryDocumentId(activeDocument.id)
      setIsHistoryOpen(true)
      setStatus('Histórico carregado')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Não foi possível carregar o histórico')
    }
  }

  const handleRestoreHistory = async (snapshot: SummaryDocument) => {
    if (!capabilitiesRef.current.restore) {
      setIsAccessOpen(true)
      return
    }
    if (!activeDocument || historyDocumentId !== activeDocument.id) return
    try {
      await restoreDocumentHistory(activeDocument.id, snapshot)
      setDocuments((current) => current.map((document) => document.id === activeDocument.id ? snapshot : document))
      activeDocumentRef.current = snapshot
      savedSignaturesRef.current.set(snapshot.id, snapshot.updatedAt)
      setSelectedItem(null)
      setDeletedSnapshot(null)
      setIsHistoryOpen(false)
      setStatus('Versão restaurada')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Não foi possível restaurar a versão')
    }
  }

  const handlePurchase = async (plan: PaymentPlan) => {
    if (
      !commercialAccess.userId
      || ['preparing', 'authorizing', 'verifying', 'payment_pending'].includes(checkoutState.phase)
    ) return
    checkoutGenerationRef.current += 1
    setCheckoutState({ plan, phase: 'preparing', message: null })
    setAccessMessage(null)
    let preparedOrderId: string | null = null
    try {
      const prepared = plan === 'monthly'
        ? await paymentServiceRef.current.prepareMonthly()
        : await paymentServiceRef.current.prepareAnnual()
      preparedOrderId = prepared.orderId
      const route = `assinar?plan=${plan}&order=${prepared.orderId}`
      const portalUrl = buildWebPortalUrl(resolveWebAppUrl(import.meta.env.VITE_WEB_APP_URL), route)
      if (!portalUrl) throw new Error('web_portal_not_configured')
      updatePendingCheckout(prepared.orderId)
      if (isTauri()) {
        const { openUrl } = await import('@tauri-apps/plugin-opener')
        await openUrl(portalUrl)
      } else {
        window.open(portalUrl, '_blank', 'noopener,noreferrer')
      }
      setCheckoutState({
        plan,
        phase: 'payment_pending',
        message: `O pagamento ${plan === 'monthly' ? 'mensal' : 'anual'} foi aberto no portal web seguro.`,
      })
      setAccessMessage('Portal de pagamento aberto. Ao retornar ao aplicativo, o acesso será atualizado automaticamente.')
    } catch (error) {
      if (preparedOrderId) updatePendingCheckout(null)
      const message = errorMessage(error, 'Não foi possível iniciar o pagamento.')
      setCheckoutState({ plan, phase: 'error', message })
      setAccessMessage(message)
    }
  }

  const handleAuthorizeMonthly = useCallback(async (cardTokenId: string) => {
    if (!monthlyCheckoutIntent || checkoutState.phase === 'authorizing') return
    setCheckoutState({
      plan: 'monthly',
      phase: 'authorizing',
      message: 'Não feche esta tela enquanto o Mercado Pago valida o cartão.',
    })
    setAccessMessage(null)
    try {
      const authorization = await paymentServiceRef.current.authorizeMonthly(
        monthlyCheckoutIntent.orderId,
        cardTokenId,
      )
      updatePendingCheckout(authorization.orderId)
      setMonthlyCheckoutIntent(null)
      setCheckoutState({
        plan: 'monthly',
        phase: 'payment_pending',
        message: 'Seu cartão foi validado. A primeira cobrança pode levar aproximadamente uma hora; o acesso será liberado automaticamente após a aprovação.',
      })
    } catch (error) {
      const message = errorMessage(error, 'Não foi possível autorizar a assinatura agora.')
      setCheckoutState({ plan: 'monthly', phase: 'error', message })
      throw error
    }
  }, [checkoutState.phase, monthlyCheckoutIntent, updatePendingCheckout])

  const handleCancelMonthly = useCallback(() => {
    if (checkoutState.phase === 'authorizing') return
    checkoutGenerationRef.current += 1
    setMonthlyCheckoutIntent(null)
    updatePendingCheckout(null)
    setCheckoutState(IDLE_CHECKOUT_STATE)
  }, [checkoutState.phase, updatePendingCheckout])

  const handleCheckPayment = useCallback(async (quiet = false) => {
    if (
      !pendingCheckoutId
      || checkoutState.phase === 'verifying'
      || !checkoutCanReconcile(checkoutState.phase)
    ) return
    const generation = checkoutGenerationRef.current
    const activePlan = checkoutState.plan
    setCheckoutState((current) => ({
      plan: current.plan,
      phase: 'verifying',
      message: quiet ? current.message : 'Consultando o pagamento no Mercado Pago…',
    }))
    setAccessMessage(null)
    try {
      const order = await paymentServiceRef.current.status(pendingCheckoutId)
      if (generation !== checkoutGenerationRef.current) return
      const orderPlan: PaymentPlan = order.productCode === 'resumoselect_pro_30d'
        ? 'monthly'
        : 'annual'
      if (order.status === 'approved') {
        const nextAccess = await commercialServiceRef.current.refresh()
        setCommercialAccess(nextAccess)
        await refreshSubscription(nextAccess.userId)
        updatePendingCheckout(null)
        setMonthlyCheckoutIntent(null)
        setCheckoutState({
          plan: orderPlan,
          phase: 'approved',
          message: 'Seu ResumoSelect Pro está ativo. Você já pode continuar criando e editando seus resumos.',
        })
      } else if (['rejected', 'cancelled', 'expired', 'failed'].includes(order.status)) {
        updatePendingCheckout(null)
        setCheckoutState({
          plan: orderPlan,
          phase: order.status === 'rejected' ? 'rejected' : 'error',
          message: order.status === 'rejected'
            ? 'O Mercado Pago não aprovou esta cobrança. Nenhum acesso foi alterado.'
            : 'O pagamento não foi concluído. Você pode iniciar uma nova tentativa.',
        })
      } else {
        setCheckoutState({
          plan: orderPlan,
          phase: 'payment_pending',
          message: orderPlan === 'monthly'
            ? 'Seu cartão foi validado. O Mercado Pago está processando a primeira cobrança, o que pode levar aproximadamente uma hora.'
            : 'O Mercado Pago ainda está processando o pagamento anual.',
        })
      }
    } catch (error) {
      if (generation !== checkoutGenerationRef.current) return
      const code = error && typeof error === 'object' && 'code' in error
        ? (error as { code?: unknown }).code
        : null
      if (code === 'checkout_order_not_found') updatePendingCheckout(null)
      const message = errorMessage(error, 'Não foi possível confirmar o pagamento.')
      setCheckoutState({ plan: activePlan, phase: 'error', message })
      if (!quiet) setAccessMessage(message)
    }
  }, [checkoutState.phase, checkoutState.plan, pendingCheckoutId, refreshSubscription, updatePendingCheckout])

  const handleCancelSubscription = useCallback(async () => {
    if (!subscription?.canCancel || isSubscriptionBusy) return
    setIsSubscriptionBusy(true)
    setAccessMessage(null)
    try {
      const next = await subscriptionServiceRef.current.cancel()
      setSubscription(next)
      updatePendingCheckout(null)
      setCheckoutState({
        plan: 'monthly',
        phase: 'approved',
        message: 'A renovação foi cancelada. Seu acesso continua até o fim do período pago.',
      })
      setAccessMessage('Renovação pausada. Não haverá uma nova cobrança automática enquanto ela estiver pausada.')
    } catch (error) {
      setAccessMessage(errorMessage(error, 'Não foi possível cancelar a renovação agora.'))
    } finally {
      setIsSubscriptionBusy(false)
    }
  }, [isSubscriptionBusy, subscription?.canCancel, updatePendingCheckout])

  const handleResumeSubscription = useCallback(async () => {
    if (isSubscriptionBusy || subscription?.lifecycle !== 'cancellation_scheduled') return
    setIsSubscriptionBusy(true)
    setAccessMessage(null)
    try {
      const next = await subscriptionServiceRef.current.resume()
      setSubscription(next)
      setCheckoutState({
        plan: 'monthly',
        phase: 'approved',
        message: 'A assinatura mensal foi reativada e a próxima cobrança está programada.',
      })
      setAccessMessage('Assinatura mensal reativada com sucesso.')
    } catch (error) {
      setAccessMessage(errorMessage(error, 'Não foi possível reativar a assinatura agora.'))
    } finally {
      setIsSubscriptionBusy(false)
    }
  }, [isSubscriptionBusy, subscription?.lifecycle])

  useEffect(() => {
    if (!commercialAccess.userId) return
    let lastReconciledAt = 0

    const reconcile = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastReconciledAt < 4_000) return
      lastReconciledAt = now

      if (pendingCheckoutId) {
        void handleCheckPayment(true)
        return
      }

      void commercialServiceRef.current.refresh()
        .then(async (nextAccess) => {
          setCommercialAccess(nextAccess)
          await refreshSubscription(nextAccess.userId).catch(() => undefined)
        })
        .catch(() => undefined)
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') reconcile()
    }
    window.addEventListener('focus', reconcile)
    document.addEventListener('visibilitychange', onVisibilityChange)
    const shouldScheduleOneCheck = Boolean(
      pendingCheckoutId
      && checkoutState.phase === 'payment_pending'
      && pendingCheckoutAutoCheckedRef.current !== pendingCheckoutId,
    )
    if (shouldScheduleOneCheck) pendingCheckoutAutoCheckedRef.current = pendingCheckoutId
    if (!pendingCheckoutId) pendingCheckoutAutoCheckedRef.current = null
    const timeout = shouldScheduleOneCheck
      ? window.setTimeout(reconcile, 30_000)
      : null

    return () => {
      window.removeEventListener('focus', reconcile)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (timeout !== null) window.clearTimeout(timeout)
    }
  }, [checkoutState.phase, commercialAccess.userId, handleCheckPayment, pendingCheckoutId, refreshSubscription])

  const menuGroups = [
    { label: 'Arquivo', actions: [
      { label: 'Novo documento', onSelect: () => setIsNewDocumentOpen(true), disabled: !commercialAccess.capabilities.create },
      { label: 'Renomear', onSelect: () => window.dispatchEvent(new CustomEvent('resumoselect:rename')), disabled: !activeDocument || !commercialAccess.capabilities.edit },
      { label: 'Exportar DOCX', onSelect: () => { void handleExportDocx() }, disabled: !activeDocument || isExporting, divider: true },
      { label: 'Exportar PDF', onSelect: () => { void handleExportPdf() }, disabled: !activeDocument || isExporting },
      { label: 'Criar backup', onSelect: () => { void handleBackup() }, divider: true },
      { label: 'Restaurar backup', onSelect: () => { void handleRestoreBackup() }, disabled: !commercialAccess.capabilities.import },
      { label: 'Lixeira de documentos', onSelect: () => { void handleOpenTrash() } },
      { label: 'Histórico do documento', onSelect: () => { void handleOpenHistory() }, disabled: !activeDocument },
      { label: 'Sair', onSelect: () => { if (isTauri()) void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().close()); else window.close() }, divider: true },
    ]},
    { label: 'Editar', actions: [
      { label: 'Desfazer última captura', onSelect: handleUndo, disabled: !activeDocument || !commercialAccess.capabilities.delete },
      { label: 'Restaurar item excluído', onSelect: handleRestoreDeleted, disabled: !deletedSnapshot || !commercialAccess.capabilities.restore },
      { label: 'Mover item para cima', onSelect: () => { if (!selectedItem) return; if (selectedItem.itemId) handleMoveTopicItem(selectedItem.blockId, selectedItem.itemId, -1); else handleMoveBlock(selectedItem.blockId, -1) }, disabled: !selectedItem || !commercialAccess.capabilities.edit, divider: true },
      { label: 'Mover item para baixo', onSelect: () => { if (!selectedItem) return; if (selectedItem.itemId) handleMoveTopicItem(selectedItem.blockId, selectedItem.itemId, 1); else handleMoveBlock(selectedItem.blockId, 1) }, disabled: !selectedItem || !commercialAccess.capabilities.edit },
      { label: 'Excluir item selecionado', onSelect: () => { if (!selectedItem) return; if (selectedItem.itemId) handleDeleteTopicItem(selectedItem.blockId, selectedItem.itemId); else handleDeleteBlock(selectedItem.blockId); setSelectedItem(null) }, disabled: !selectedItem || !commercialAccess.capabilities.delete },
      { label: 'Localizar no documento', onSelect: () => document.querySelector<HTMLTextAreaElement>('.paper-scroll textarea')?.focus(), disabled: !activeDocument },
    ]},
    { label: 'Ferramentas', actions: [
      { label: 'Capturar texto', onSelect: () => { void handleCaptureText() }, disabled: !activeDocument || !commercialAccess.capabilities.capture },
      { label: 'Capturar imagem', onSelect: handleCaptureImage, disabled: !activeDocument || !commercialAccess.capabilities.capture },
      { label: 'Criar tópico', onSelect: () => { void handleCreateTopic() }, disabled: !activeDocument || !commercialAccess.capabilities.capture },
      { label: shortcutsEnabled ? 'Pausar atalhos' : 'Ativar atalhos', onSelect: () => { void handleToggleShortcuts() }, disabled: !activeDocument || !commercialAccess.capabilities.capture, divider: true },
      { label: 'Preferências', onSelect: () => setIsPreferencesOpen(true) },
      { label: 'Exportar diagnóstico', onSelect: () => { void handleExportDiagnostic() } },
    ]},
    { label: 'Exibir', actions: [
      ...([80, 100, 125] as const).map((zoom) => ({ label: `Zoom ${zoom}%${preferences.zoom === zoom ? ' ✓' : ''}`, onSelect: () => setPreferences((current) => ({ ...current, zoom })) })),
      { label: preferences.showSidebar ? 'Ocultar documentos' : 'Mostrar documentos', onSelect: () => setPreferences((current) => ({ ...current, showSidebar: !current.showSidebar })), divider: true },
      { label: preferences.showInspector ? 'Ocultar inspetor' : 'Mostrar inspetor', onSelect: () => setPreferences((current) => ({ ...current, showInspector: !current.showInspector })) },
      { label: 'Tela cheia', onSelect: () => { void toggleFullscreen() } },
      { label: `Tema claro${preferences.theme === 'light' ? ' ✓' : ''}`, onSelect: () => setPreferences((current) => ({ ...current, theme: 'light' })), divider: true },
      { label: `Tema escuro${preferences.theme === 'dark' ? ' ✓' : ''}`, onSelect: () => setPreferences((current) => ({ ...current, theme: 'dark' })) },
      { label: `Usar tema do sistema${preferences.theme === 'system' ? ' ✓' : ''}`, onSelect: () => setPreferences((current) => ({ ...current, theme: 'system' })) },
    ]},
    { label: 'Ajuda', actions: [
      { label: 'Como usar', onSelect: () => setInfoDialog('help') },
      { label: 'Atalhos', onSelect: () => setIsPreferencesOpen(true) },
      { label: 'Termos e privacidade', onSelect: () => setInfoDialog('legal'), divider: true },
      { label: 'Sobre', onSelect: () => setInfoDialog('about') },
    ]},
  ]

  return (
    <div className="app-frame">
      <AppMenu groups={menuGroups} />
      <CommercialAccess
        access={commercialAccess}
        busy={isAccessBusy}
        checkoutBusy={['preparing', 'authorizing', 'verifying'].includes(checkoutState.phase)}
        checkoutState={checkoutState}
        hasPendingCheckout={Boolean(pendingCheckoutId)}
        monthlyIntent={monthlyCheckoutIntent}
        subscription={subscription}
        subscriptionBusy={isSubscriptionBusy}
        message={accessMessage}
        open={isAccessOpen}
        onClose={() => setIsAccessOpen(false)}
        onOpen={() => setIsAccessOpen(true)}
        onOpenWebPortal={handleOpenWebPortal}
        onRefresh={() => runAccessAction(() => commercialServiceRef.current.refresh())}
        onPurchase={handlePurchase}
        onAuthorizeMonthly={handleAuthorizeMonthly}
        onCancelMonthly={handleCancelMonthly}
        onCancelSubscription={handleCancelSubscription}
        onResumeSubscription={handleResumeSubscription}
        onChooseAnnual={() => handlePurchase('annual')}
        onCheckPayment={handleCheckPayment}
        onSignIn={(email, password) => runAccessAction(() => commercialServiceRef.current.signIn(email, password))}
        onRequestPasswordReset={handlePasswordResetRequest}
        onUpdatePassword={handlePasswordUpdate}
        onGoogleSignIn={handleGoogleSignIn}
        googleBusy={isGoogleBusy}
        onSignOut={() => runAccessAction(() => commercialServiceRef.current.signOut())}
        onSignUp={(fullName, email, password) => runAccessAction(() => commercialServiceRef.current.signUp(fullName, email, password))}
        confirmationEmail={confirmationEmail}
        passwordRecovery={passwordRecovery}
        onCancelConfirmation={() => {
          setConfirmationEmail(null)
          setAccessMessage(null)
        }}
        onResendConfirmation={async (email) => {
          setIsAccessBusy(true)
          setAccessMessage(null)
          try {
            await commercialServiceRef.current.resendConfirmation(email)
            setAccessMessage('Um novo código foi enviado. Use somente o e-mail mais recente.')
          } catch (error) {
            setAccessMessage(errorMessage(error, 'Não foi possível reenviar o código.'))
          } finally {
            setIsAccessBusy(false)
          }
        }}
        onVerifyEmail={(email, token) => runAccessAction(() => commercialServiceRef.current.verifyEmail(email, token))}
      />
      <div className={`app-shell ${!preferences.showSidebar ? 'sidebar-hidden' : ''} ${!preferences.showInspector ? 'inspector-hidden' : ''}`} style={{ '--editor-zoom': preferences.zoom / 100 } as React.CSSProperties}>
      <Sidebar
        activeId={activeId}
        documents={documents}
        onCreate={() => setIsNewDocumentOpen(true)}
        onDelete={handleDeleteDocument}
        onRename={handleRenameDocument}
        onSelect={handleSelectDocument}
        readOnly={!commercialAccess.capabilities.edit}
        onCheckUpdate={() => { void checkUpdates() }}
        onOpenUpdate={() => setIsUpdateDialogOpen(true)}
        updateStatus={updateStatus}
        updateVersion={availableUpdate?.version ?? null}
      />

      <div className="main-shell">
        <Toolbar
          activeDocument={activeDocument}
          shortcuts={preferences.shortcuts}
          shortcutsEnabled={shortcutsEnabled}
          onCaptureImage={handleCaptureImage}
          onCaptureText={handleCaptureText}
          onCreateTopic={handleCreateTopic}
          onExportDocx={handleExportDocx}
          onExportPdf={handleExportPdf}
          onFinish={() => setIsFinishOpen(true)}
          onToggleShortcuts={handleToggleShortcuts}
          onUndo={handleUndo}
          readOnly={!commercialAccess.capabilities.capture}
          canExport={commercialAccess.capabilities.export}
          isExporting={isExporting}
          saveState={saveState}
        />
        <DocumentEditor
          document={activeDocument}
          onDeleteBlock={handleDeleteBlock}
          onDeleteTopicItem={handleDeleteTopicItem}
          onMoveTopicItem={handleMoveTopicItem}
          onMoveBlockToIndex={handleMoveBlockToIndex}
          onMoveTopicItemToIndex={handleMoveTopicItemToIndex}
          onFormatTopicItem={handleFormatTopicItem}
          onMergeWithPrevious={handleMergeWithPrevious}
          onMergeTopicItemWithPrevious={handleMergeTopicItemWithPrevious}
          onEditorUndo={() => handleEditorHistory('undo')}
          onEditorRedo={() => handleEditorHistory('redo')}
          canEditorUndo={editorHistoryState.canUndo}
          canEditorRedo={editorHistoryState.canRedo}
          onUpdateImage={handleUpdateImage}
          onRecognizeImage={(blockId, itemId, src) => { void handleRecognizeImage(blockId, itemId, src) }}
          onFormatBlock={handleFormatBlock}
          onMergeBlocks={handleMergeBlocks}
          onMoveBlock={handleMoveBlock}
          onUpdateTopicItem={handleUpdateTopicItem}
          onUpdateBlock={handleUpdateBlock}
          readOnly={!commercialAccess.capabilities.edit}
          onSelectItem={(blockId, itemId) => setSelectedItem({ blockId, itemId })}
          onCreateDocument={() => commercialAccess.capabilities.create ? setIsNewDocumentOpen(true) : setIsAccessOpen(true)}
          onCaptureText={() => { void handleCaptureText() }}
          onCaptureImage={handleCaptureImage}
          onCreateTopic={() => { void handleCreateTopic() }}
        />
      </div>

      <Inspector
        activeDocument={activeDocument}
        shortcuts={preferences.shortcuts}
        shortcutsEnabled={shortcutsEnabled}
        onOpenPreferences={() => setIsPreferencesOpen(true)}
        preferences={preferences}
        status={status}
      />

      {isPreferencesOpen && (
        <PreferencesDialog
          initial={preferences}
          onClose={() => {
            setPreviewTheme(null)
            setIsPreferencesOpen(false)
          }}
          onPreviewTheme={setPreviewTheme}
          onShortcutRecordingChange={handleShortcutRecordingChange}
          onSave={async (next) => {
            const saved = await handleSavePreferences(next)
            if (saved) {
              setPreviewTheme(null)
              setIsPreferencesOpen(false)
            }
          }}
        />
      )}

      {isSelectingImage && (
        <CaptureOverlay
          onCancel={() => {
            setIsSelectingImage(false)
            setStatus('Captura de imagem cancelada')
          }}
          onCapture={handleImageRegion}
        />
      )}
      </div>

      {updateNotice && <UpdateNotice notice={updateNotice} onClose={() => setUpdateNotice(null)} />}
      {infoDialog && <InfoDialog kind={infoDialog} onClose={() => setInfoDialog(null)} />}
      {deletedSnapshot && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>Conteúdo enviado para a lixeira.</span>
          <button onClick={handleRestoreDeleted}>Desfazer</button>
          <button className="toast-close" aria-label="Dispensar aviso" onClick={() => setDeletedSnapshot(null)}>×</button>
        </div>
      )}
      {isHistoryOpen && (
        <HistoryDialog
          snapshots={history ?? []}
          current={activeDocument}
          onClose={() => setIsHistoryOpen(false)}
          onRestore={(snapshot) => { void handleRestoreHistory(snapshot) }}
        />
      )}
      {isTrashOpen && (
        <TrashDialog
          items={trashItems}
          busyId={trashBusyId}
          error={trashError}
          onClose={() => setIsTrashOpen(false)}
          onRestore={(id) => { void handleRestoreTrashedDocument(id) }}
          onDeletePermanently={(id) => { void handlePermanentlyDeleteDocument(id) }}
        />
      )}
      {isFinishOpen && (
        <FinishDialog
          document={activeDocument}
          onClose={() => setIsFinishOpen(false)}
          onExport={(format) => {
            setIsFinishOpen(false)
            if (format === 'docx') void handleExportDocx()
            else void handleExportPdf()
          }}
        />
      )}
      {isNewDocumentOpen && <NewDocumentDialog onClose={() => setIsNewDocumentOpen(false)} onCreate={(template) => { void handleCreateDocument(template) }} />}
      {availableUpdate && isUpdateDialogOpen && (
        <UpdateDialog
          update={availableUpdate}
          progress={updateProgress}
          installing={isInstallingUpdate}
          ready={updateStatus === 'ready'}
          onClose={() => { if (!isInstallingUpdate) setIsUpdateDialogOpen(false) }}
          onInstall={() => { void installUpdate(availableUpdate) }}
          onRestart={async () => {
            try {
              await flushPendingDocuments()
              await availableUpdate.restart()
            } catch (error) {
              setUpdateStatus('error')
              setUpdateNotice({
                tone: 'error',
                title: 'Não foi possível reiniciar',
                message: errorMessage(error, 'Tente reiniciar o aplicativo novamente.'),
              })
            }
          }}
        />
      )}
    </div>
  )
}

export default App

function UpdateNotice({ notice, onClose }: { notice: UpdateNotice; onClose: () => void }) {
  const Icon = notice.tone === 'error'
    ? CircleAlert
    : CheckCircle2

  return (
    <div className={`update-notice update-notice--${notice.tone}`} role="status" aria-live="polite">
      <span className="update-notice-icon" aria-hidden="true"><Icon size={17} /></span>
      <span className="update-notice-body">
        <strong>{notice.title}</strong>
        <span>{notice.message}</span>
      </span>
      <button className="update-notice-close" onClick={onClose} aria-label="Dispensar aviso de atualização" type="button">×</button>
    </div>
  )
}

type InfoSection = { title: string; body: string }
type InfoFact = { label: string; value: string }
type InfoContent = {
  kicker: string
  title: string
  intro: string
  facts?: InfoFact[]
  sections: InfoSection[]
}

function InfoDialog({ kind, onClose }: { kind: 'about' | 'help' | 'legal'; onClose: () => void }) {
  const contents: Record<'about' | 'help' | 'legal', InfoContent> = {
    about: {
      kicker: 'ResumoSelect Pro · beta final',
      title: 'Sobre o ResumoSelect',
      intro: 'Uma área de trabalho para capturar referências, organizar ideias e transformar material bruto em resumos prontos para revisar, compartilhar ou exportar.',
      facts: [
        { label: 'Versão', value: __APP_VERSION__ },
        { label: 'Plataforma', value: 'Windows' },
        { label: 'Conteúdo', value: 'Armazenamento local' },
        { label: 'Desenvolvido por', value: '@felipecabraw' },
      ],
      sections: [
        { title: 'Um fluxo direto', body: 'Capture textos e imagens, agrupe o conteúdo em tópicos e mantenha a ordem da pesquisa sem sair do aplicativo.' },
        { title: 'O que esta versão entrega', body: `A versão ${__APP_VERSION__} reúne edição por seleção, marca-texto, captura alternativa pela rodinha do mouse, OCR, histórico, backup e exportação para DOCX e PDF.` },
        { title: 'Acesso e suporte', body: 'Novas contas elegíveis recebem um período de teste. Para dúvidas sobre acesso, privacidade ou pagamentos, fale pelo e-mail felipecabraw@gmail.com.' },
      ],
    },
    help: {
      kicker: 'Guia rápido',
      title: 'Como usar',
      intro: 'Comece por um documento e use as capturas para construir o resumo no ritmo da sua pesquisa.',
      facts: [
        { label: 'Novo tópico', value: 'Alt + Q' },
        { label: 'Texto selecionado', value: 'Alt + A' },
        { label: 'Alternativa para texto', value: 'Clique da rodinha' },
        { label: 'Área da tela', value: 'Alt + S' },
        { label: 'Desfazer captura', value: 'Alt + Z' },
      ],
      sections: [
        { title: '1. Crie ou abra um documento', body: 'Use Novo documento para escolher um modelo ou abrir um espaço em branco. O salvamento acontece automaticamente enquanto você trabalha.' },
        { title: '2. Capture na ordem certa', body: 'Abra um tópico com Alt + Q antes de iniciar uma sequência. Textos e imagens capturados em seguida ficam agrupados nesse tópico.' },
        { title: '3. Proteja seu trabalho', body: 'Use Arquivo > Criar backup para gerar uma cópia manual. Backups automáticos ficam em Documentos / ResumoSelect Backups.' },
      ],
    },
    legal: {
      kicker: `Informações legais · ${__APP_VERSION__}`,
      title: 'Termos e privacidade',
      intro: 'Este resumo apresenta, em linguagem direta, como o ResumoSelect Pro trata dados, oferece acesso e processa pagamentos nesta versão beta.',
      facts: [
        { label: 'Responsável', value: 'FELIPE CABRAL FAGUNDES BEZERRA' },
        { label: 'CPF', value: '04864817430' },
        { label: 'Atualização', value: '11 de setembro de 2026' },
        { label: 'Documentos', value: 'Mantidos neste computador' },
        { label: 'Pagamento', value: 'Mercado Pago' },
        { label: 'Contato', value: 'felipecabraw@gmail.com' },
      ],
      sections: [
        { title: 'Responsável pelo serviço', body: 'O ResumoSelect Pro é desenvolvido por FELIPE CABRAL FAGUNDES BEZERRA, CPF 04864817430, com endereço na Av. Romualdo Galvão, 2235, Natal/RN. O canal de contato é felipecabraw@gmail.com.' },
        { title: 'Conta e acesso', body: 'O cadastro usa e-mail e senha. Novas contas elegíveis recebem sete dias gratuitos, sem cartão. O plano mensal custa R$ 19,90 por mês, com cobrança recorrente no cartão. O anual custa R$ 159,90 em pagamento único por 365 dias, sem renovação automática.' },
        { title: 'Dados e armazenamento', body: 'Textos, imagens, títulos, histórico e preferências permanecem no computador e não são enviados ao Supabase. O serviço remoto trata dados de conta, acesso, licença, dispositivos e um identificador não reversível da instalação. Backups podem conter material confidencial e não têm criptografia própria.' },
        { title: 'Pagamentos e atualizações', body: 'O checkout ocorre no ambiente externo do Mercado Pago. O ResumoSelect não recebe nem armazena o número completo do cartão ou o CVV. O aplicativo consulta a internet para autenticação, acesso, licenças, pagamento e atualizações.' },
        { title: 'Propriedade intelectual', body: 'O aplicativo, código, marca, interface e materiais associados são protegidos pelas Leis 9.609/1998 e 9.610/1998. Sem autorização, não é permitido copiar, compartilhar, vender, modificar, fraudar licenças, fazer engenharia reversa ou burlar autenticação e atualizações, ressalvadas as exceções legais. A violação pode gerar medidas civis e, quando presentes os requisitos legais, responsabilidade penal.' },
        { title: 'Direitos e contato', body: `Solicitações sobre conta, privacidade, correção, exclusão ou informações sobre o tratamento, nos termos da LGPD, podem ser enviadas para felipecabraw@gmail.com. Este documento acompanha a versão ${__APP_VERSION__} e poderá ser atualizado quando o serviço evoluir.` },
      ],
    },
  }
  const content = contents[kind]
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useDialogKeyboard(dialogRef, onClose)
  return (
    <div className="dialog-layer" onMouseDown={onClose}>
      <div ref={dialogRef} className="app-dialog info-dialog" role="dialog" aria-modal="true" aria-labelledby="info-dialog-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <div className="info-dialog-brand">
            <img className="info-dialog-mark" src="/app-icon.png" alt="" />
            <div>
              <span className="dialog-kicker">{content.kicker}</span>
              <h2 id="info-dialog-title">{content.title}</h2>
            </div>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Fechar" type="button">×</button>
        </div>
        <p className="info-dialog-intro">{content.intro}</p>
        {content.facts && (
          <dl className="info-dialog-facts">
            {content.facts.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="info-dialog-sections">
          {content.sections.map((section) => (
            <section className="info-dialog-section" key={section.title}>
              <h3>{section.title}</h3>
              <p>{section.body}</p>
            </section>
          ))}
        </div>
        <div className="dialog-actions"><button className="confirm-button" onClick={onClose} type="button">Fechar</button></div>
      </div>
    </div>
  )
}

function PreferencesDialog({
  initial,
  onClose,
  onPreviewTheme,
  onShortcutRecordingChange,
  onSave,
}: {
  initial: AppPreferences
  onClose: () => void
  onPreviewTheme: (theme: AppPreferences['theme']) => void
  onShortcutRecordingChange: (recording: boolean) => void
  onSave: (preferences: AppPreferences) => void
}) {
  const [draft, setDraft] = useState(initial)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useDialogKeyboard(dialogRef, onClose)

  const updateShortcut = (key: Exclude<keyof ShortcutSettings, 'alternatives'>, value: string) => {
    setDraft((current) => ({
      ...current,
      shortcuts: {
        ...current.shortcuts,
        [key]: value,
      },
    }))
  }

  const updateAlternative = (key: ShortcutAction, value: string | null) => {
    setDraft((current) => ({
      ...current,
      shortcuts: {
        ...current.shortcuts,
        alternatives: {
          ...current.shortcuts.alternatives,
          [key]: value,
        },
      },
    }))
  }

  const shortcutFields: Array<{ key: ShortcutAction; label: string; description: string }> = [
    { key: 'text', label: 'Capturar texto selecionado', description: 'A captura respeita o texto que estiver selecionado na outra janela.' },
    { key: 'image', label: 'Capturar área da tela', description: 'Inicia a seleção de uma região da tela.' },
    { key: 'topic', label: 'Novo tópico', description: 'Captura o texto e cria um tópico no documento.' },
    { key: 'undo', label: 'Desfazer último bloco', description: 'Remove a última captura adicionada.' },
  ]

  return (
    <div className="dialog-layer" role="presentation" onMouseDown={onClose}>
      <div ref={dialogRef} className="app-dialog preferences-dialog" role="dialog" aria-modal="true" aria-labelledby="preferences-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <div>
            <span className="dialog-kicker">Preferências</span>
            <h2 id="preferences-title">Captura e organização</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </div>

        <div className="segmented-field">
          <span>Aparência</span>
          <div className="segmented-control" aria-label="Tema do aplicativo">
            {([['light', 'Claro'], ['dark', 'Escuro'], ['system', 'Sistema']] as const).map(([value, label]) => (
              <button
                type="button"
                aria-pressed={draft.theme === value}
                className={draft.theme === value ? 'selected' : ''}
                key={value}
                onClick={() => {
                  setDraft((current) => ({ ...current, theme: value }))
                  onPreviewTheme(value)
                }}
              >{label}</button>
            ))}
          </div>
        </div>

        <div className="backup-settings">
          <label><input type="checkbox" checked={draft.autoBackupEnabled ?? false} onChange={(event) => setDraft((current) => ({ ...current, autoBackupEnabled: event.target.checked }))} /><span>Ativar backups automáticos</span></label>
          <p className="preference-hint">As cópias são mantidas em Documentos\ResumoSelect Backups e sobrevivem a atualizações ou desinstalações.</p>
          <label><span>Intervalo</span><select disabled={!draft.autoBackupEnabled} value={draft.autoBackupIntervalHours ?? 24} onChange={(event) => setDraft((current) => ({ ...current, autoBackupIntervalHours: Number(event.target.value) }))}><option value={6}>A cada 6 horas</option><option value={12}>A cada 12 horas</option><option value={24}>Diariamente</option><option value={168}>Semanalmente</option></select></label>
          {draft.lastAutoBackupAt && <small>Último backup: {new Date(draft.lastAutoBackupAt).toLocaleString('pt-BR')}</small>}
        </div>

        <div className="shortcut-settings-intro" role="note">
          <strong>Dois atalhos por comando</strong>
          <span>O primeiro é o padrão e continua ativo. O segundo é opcional: clique no campo e pressione uma combinação de teclas ou um botão do mouse. A rodinha já vem configurada para capturar texto.</span>
          <span>Enquanto você grava, os atalhos ativos ficam pausados para registrar combinações como Alt + Q corretamente e voltam ao terminar. Cada combinação precisa ser exclusiva no aplicativo.</span>
        </div>

        <div className="settings-grid">
          {shortcutFields.map(({ key, label, description }) => (
            <section className="shortcut-setting" key={key}>
              <div className="shortcut-setting-heading">
                <strong>{label}</strong>
                <small>{description}</small>
              </div>
              <div className="shortcut-binding-grid">
                <ShortcutRecorder
                  label="Atalho principal"
                  value={draft.shortcuts[key]}
                  onChange={(value) => updateShortcut(key, value ?? '')}
                  onRecordingChange={onShortcutRecordingChange}
                />
                <ShortcutRecorder
                  label="Segundo atalho"
                  value={draft.shortcuts.alternatives[key]}
                  allowClear
                  onChange={(value) => updateAlternative(key, value)}
                  onRecordingChange={onShortcutRecordingChange}
                />
              </div>
            </section>
          ))}
        </div>

        <div className="segmented-field">
          <span>Formato dos tópicos ao exportar</span>
          <div className="segmented-control">
            {[
              ['numeric', '1) 2) 3)'],
              ['bullet', '• • •'],
              ['nominal', 'Tópico 1:'],
            ].map(([value, label]) => (
              <button
                className={draft.topicStyle === value ? 'selected' : ''}
                key={value}
                onClick={() => setDraft((current) => ({ ...current, topicStyle: value as AppPreferences['topicStyle'] }))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose}>
            Cancelar
          </button>
          <button className="confirm-button" onClick={() => onSave(draft)}>
            Salvar preferências
          </button>
        </div>
      </div>
    </div>
  )
}

function HistoryDialog({ snapshots, current, onClose, onRestore }: { snapshots: SummaryDocument[]; current: SummaryDocument | null; onClose: () => void; onRestore: (snapshot: SummaryDocument) => void }) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const [compare, setCompare] = useState<SummaryDocument | null>(null)
  useDialogKeyboard(dialogRef, onClose)
  return (
    <div className="dialog-layer" onMouseDown={onClose}>
      <div ref={dialogRef} className="app-dialog history-dialog" role="dialog" aria-modal="true" aria-labelledby="history-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header"><div><span className="dialog-kicker">Recuperação</span><h2 id="history-title">Histórico do documento</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></div>
        {snapshots.length === 0 ? <p className="dialog-copy">Ainda não há versões anteriores disponíveis.</p> : (
          <ol className="history-list">{snapshots.map((snapshot, index) => <li key={`${snapshot.updatedAt}-${index}`}><div><strong>{new Date(snapshot.updatedAt).toLocaleString('pt-BR')}</strong><span>{snapshot.blocks.length} blocos · {documentWordCount(snapshot)} palavras</span></div><span className="history-actions"><button onClick={() => setCompare(snapshot)}>Comparar</button><button onClick={() => onRestore(snapshot)}>Restaurar</button></span></li>)}</ol>
        )}
        {compare && current && <div className="history-compare"><strong>Comparação simples</strong><div><span>Atual: {current.blocks.length} blocos · {documentWordCount(current)} palavras</span><span>Versão: {compare.blocks.length} blocos · {documentWordCount(compare)} palavras</span><span>Diferença: {compare.blocks.length - current.blocks.length >= 0 ? '+' : ''}{compare.blocks.length - current.blocks.length} blocos · {documentWordCount(compare) - documentWordCount(current) >= 0 ? '+' : ''}{documentWordCount(compare) - documentWordCount(current)} palavras</span></div></div>}
        <div className="dialog-actions"><button className="secondary-button" onClick={onClose}>Fechar</button></div>
      </div>
    </div>
  )
}

function FinishDialog({ document, onClose, onExport }: { document: SummaryDocument | null; onClose: () => void; onExport: (format: 'docx' | 'pdf') => void }) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useDialogKeyboard(dialogRef, onClose)
  const documentTitle = document?.title ?? 'Resumo'
  return (
    <div className="dialog-layer" onMouseDown={onClose}>
      <div ref={dialogRef} className="app-dialog finish-dialog" role="dialog" aria-modal="true" aria-labelledby="finish-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header"><div><span className="dialog-kicker">Resumo concluído</span><h2 id="finish-title">Como deseja salvar?</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></div>
        <p className="dialog-copy">Escolha o formato final de <strong>{documentTitle}</strong>. O documento editável continuará disponível no aplicativo.</p>
        <div className="format-options">
          <button onClick={() => onExport('docx')}><strong>Salvar em Word</strong><span>.docx · editável, com tópicos e listas</span></button>
          <button onClick={() => onExport('pdf')}><strong>Salvar em PDF</strong><span>.pdf · diagramado e pronto para leitura</span></button>
        </div>
        <div className="dialog-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button></div>
      </div>
    </div>
  )
}

function NewDocumentDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (template: DocumentTemplate) => void }) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useDialogKeyboard(dialogRef, onClose)
  const templates: Array<{ id: DocumentTemplate; title: string; description: string }> = [
    { id: 'blank', title: 'Em branco', description: 'Comece livremente com suas capturas.' },
    { id: 'study', title: 'Estudo', description: 'Conceitos, exemplos e pontos para revisar.' },
    { id: 'meeting', title: 'Reunião', description: 'Objetivo, decisões e próximos passos.' },
    { id: 'legal', title: 'Jurídico', description: 'Contexto, fundamentos e conclusão.' },
  ]
  return <div className="dialog-layer" onMouseDown={onClose}><div ref={dialogRef} className="app-dialog template-dialog" role="dialog" aria-modal="true" aria-labelledby="template-title" onMouseDown={(event) => event.stopPropagation()}><div className="dialog-header"><div><span className="dialog-kicker">Novo resumo</span><h2 id="template-title">Escolha um modelo</h2></div><button className="icon-button" onClick={onClose} aria-label="Fechar">×</button></div><div className="template-grid">{templates.map((template) => <button key={template.id} onClick={() => onCreate(template.id)}><strong>{template.title}</strong><span>{template.description}</span></button>)}</div><div className="dialog-actions"><button className="secondary-button" onClick={onClose}>Cancelar</button></div></div></div>
}

function UpdateDialog({ update, progress, installing, ready, onClose, onInstall, onRestart }: {
  update: AvailableUpdate
  progress: UpdateProgress | null
  installing: boolean
  ready: boolean
  onClose: () => void
  onInstall: () => void
  onRestart: () => void
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useDialogKeyboard(dialogRef, onClose)
  return (
    <div className="dialog-layer">
      <div ref={dialogRef} className="app-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title">
        <div className="dialog-header">
          <div className="update-dialog-brand">
            <img className="update-dialog-logo" src="/app-icon.png" alt="" width="38" height="38" />
            <div><span className="dialog-kicker">Atualização disponível</span><h2 id="update-title">ResumoSelect {update.version}</h2></div>
          </div>
        </div>
        <p className="dialog-copy">{update.notes}</p>
        {update.date && <p className="update-date">Publicada em {new Date(update.date).toLocaleDateString('pt-BR')}</p>}
        {progress && <div className="update-progress" role="status" aria-live="polite"><progress max={100} value={progress.percent ?? undefined} /><span>{ready ? 'Atualização pronta. Reinicie quando concluir seu trabalho.' : progress.percent === undefined ? 'Baixando atualização…' : `${progress.percent}% baixado`}</span></div>}
        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} disabled={installing}>Depois</button>
          <button
            className="confirm-button"
            disabled={installing}
            onClick={ready ? onRestart : onInstall}
          >
            {installing ? 'Baixando e instalando…' : ready ? 'Reiniciar agora' : 'Baixar atualização'}
          </button>
        </div>
      </div>
    </div>
  )
}

function useDialogKeyboard(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('button, input, [tabindex]:not([tabindex="-1"])')?.focus())
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
      if (event.key !== 'Tab' || !ref.current) return
      const items = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')]
      const first = items[0]
      const last = items.at(-1)
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault() }
      if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault() }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => { window.removeEventListener('keydown', handleKeyDown); previousFocus?.focus() }
  }, [ref])
}
