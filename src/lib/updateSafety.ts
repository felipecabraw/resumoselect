import type { AutomaticBackupResult } from './desktop'

type UpdateSafetyOptions = {
  hasDocuments: boolean
  flush: () => Promise<void>
  backup: () => Promise<AutomaticBackupResult>
}

/** Flushes pending edits and creates an external recovery point before an update. */
export async function prepareForUpdate({ hasDocuments, flush, backup }: UpdateSafetyOptions) {
  await flush()
  return hasDocuments ? backup() : null
}
