/** Only allow automatic closing after the edits are stored or recovered. */
export async function protectBeforeClose(flush: () => Promise<void>, recover: () => Promise<unknown>) {
  try {
    await flush()
  } catch {
    await recover()
  }
}
