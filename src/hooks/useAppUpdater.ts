import { useCallback, useEffect, useState, type MutableRefObject } from 'react'

import { runRecoverySnapshotBackup } from '../lib/desktop'
import { prepareForUpdate } from '../lib/updateSafety'
import {
  checkForAppUpdate,
  type AvailableUpdate,
  type UpdateProgress,
  type UpdateStatus,
} from '../lib/updater'
import type { LibraryFolder, SummaryDocument } from '../types'

export type UpdateNotice = {
  tone: 'info' | 'success' | 'error'
  title: string
  message: string
}

export function useAppUpdater({
  documentsRef,
  foldersRef,
  flushPendingDocuments,
}: {
  documentsRef: MutableRefObject<SummaryDocument[]>
  foldersRef: MutableRefObject<LibraryFolder[]>
  flushPendingDocuments: () => Promise<void>
}) {
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate | null>(null)
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false)
  const [isUpdateDialogOpen, setIsUpdateDialogOpen] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle')
  const [updateNotice, setUpdateNotice] = useState<UpdateNotice | null>(null)
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null)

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

  const installUpdate = useCallback(
    async (update: AvailableUpdate) => {
      setIsInstallingUpdate(true)
      setUpdateStatus('downloading')
      setUpdateProgress({ phase: 'started', downloadedBytes: 0 })

      try {
        await prepareForUpdate({
          hasDocuments: documentsRef.current.length > 0,
          flush: flushPendingDocuments,
          backup: () => runRecoverySnapshotBackup(documentsRef.current, foldersRef.current),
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
    },
    [documentsRef, flushPendingDocuments, foldersRef],
  )

  const restartUpdate = useCallback(
    async (update: AvailableUpdate) => {
      try {
        await flushPendingDocuments()
        await update.restart()
      } catch (error) {
        setUpdateStatus('error')
        const message =
          typeof error === 'string' && error.trim()
            ? error
            : error instanceof Error && error.message.trim()
              ? error.message
              : 'Tente reiniciar o aplicativo novamente.'
        setUpdateNotice({
          tone: 'error',
          title: 'Não foi possível reiniciar',
          message,
        })
      }
    },
    [flushPendingDocuments],
  )

  useEffect(() => {
    if (!updateNotice) return
    const timer = window.setTimeout(() => setUpdateNotice(null), 5600)
    return () => window.clearTimeout(timer)
  }, [updateNotice])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void checkUpdates(true)
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [checkUpdates])

  return {
    availableUpdate,
    isInstallingUpdate,
    isUpdateDialogOpen,
    setIsUpdateDialogOpen,
    updateStatus,
    updateNotice,
    setUpdateNotice,
    updateProgress,
    checkUpdates,
    installUpdate,
    restartUpdate,
  }
}
