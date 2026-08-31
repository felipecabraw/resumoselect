import { isTauri } from './desktop'

export type UpdateProgress = {
  phase: 'started' | 'downloading' | 'finished'
  downloadedBytes: number
  totalBytes?: number
  percent?: number
}

export type AvailableUpdate = {
  version: string
  notes: string
  date?: string
  install: (onProgress?: (progress: UpdateProgress) => void) => Promise<void>
  restart: () => Promise<void>
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error'

export async function checkForAppUpdate(): Promise<AvailableUpdate | null> {
  if (!isTauri()) return null
  const [{ check }, { relaunch }] = await Promise.all([
    import('@tauri-apps/plugin-updater'),
    import('@tauri-apps/plugin-process'),
  ])
  const update = await check()
  if (!update) return null
  return {
    version: update.version,
    notes: update.body ?? 'Correções e melhorias de estabilidade.',
    date: update.date,
    install: async (onProgress) => {
      let downloadedBytes = 0
      let totalBytes: number | undefined

      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          downloadedBytes = 0
          totalBytes = event.data.contentLength
          onProgress?.({ phase: 'started', downloadedBytes, totalBytes, percent: totalBytes ? 0 : undefined })
          return
        }

        if (event.event === 'Progress') {
          downloadedBytes += event.data.chunkLength
          onProgress?.({
            phase: 'downloading',
            downloadedBytes,
            totalBytes,
            percent: totalBytes ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : undefined,
          })
          return
        }

        onProgress?.({ phase: 'finished', downloadedBytes, totalBytes, percent: totalBytes ? 100 : undefined })
      })
    },
    restart: async () => {
      await relaunch()
    },
  }
}
