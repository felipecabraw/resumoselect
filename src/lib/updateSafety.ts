import { isLicenseAccessDenied, type AutomaticBackupResult } from './desktop'

type UpdateSafetyOptions = {
  hasDocuments: boolean
  flush: () => Promise<void>
  backup: () => Promise<AutomaticBackupResult>
}

/**
 * Flushes pending edits and creates an external recovery point before an
 * update. A complete in-memory snapshot is sufficient when persistence is
 * unavailable (for example, after access expires).
 */
export async function prepareForUpdate({ hasDocuments, flush, backup }: UpdateSafetyOptions) {
  try {
    await flush()
  } catch (flushError) {
    if (!hasDocuments || !isLicenseAccessDenied(flushError)) throw flushError
    return backup()
  }
  return hasDocuments ? backup() : null
}
