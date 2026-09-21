export type AutomaticBackupResult = {
  createdAt: string
  fileName: string
}

const HOUR_MS = 3_600_000
export const AUTOMATIC_BACKUP_MIN_DELAY_MS = 5_000

function parseTimestamp(value: string) {
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric < 1_000_000_000_000 ? numeric * 1_000 : numeric
  }

  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) ? parsed : null
}

export function automaticBackupDelayMs(
  lastAutoBackupAt: string | undefined,
  intervalHours: number | undefined,
  now = Date.now(),
) {
  const requestedHours = Number(intervalHours ?? 24)
  const hours = Number.isFinite(requestedHours) ? Math.max(1, requestedHours) : 24
  // Older builds stored recovery timestamps as epoch milliseconds. Invalid
  // values are treated as recent so they cannot create a five-second loop.
  const last = lastAutoBackupAt ? (parseTimestamp(lastAutoBackupAt) ?? now) : 0
  const elapsed = Math.max(0, now - last)
  return Math.max(AUTOMATIC_BACKUP_MIN_DELAY_MS, hours * HOUR_MS - elapsed)
}

export function formatAutomaticBackupTimestamp(value: string) {
  const timestamp = parseTimestamp(value)
  return timestamp === null ? 'data inválida' : new Date(timestamp).toLocaleString('pt-BR')
}

export async function runAutomaticBackupCycle(
  flushPendingDocuments: () => Promise<void>,
  runAutomaticBackup: () => Promise<AutomaticBackupResult>,
) {
  await flushPendingDocuments()
  return runAutomaticBackup()
}
