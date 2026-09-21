import { describe, expect, it } from 'vitest'

import {
  automaticBackupDelayMs,
  formatAutomaticBackupTimestamp,
  runAutomaticBackupCycle,
} from './automaticBackup'

describe('automatic backup scheduling', () => {
  it('understands legacy numeric timestamps without scheduling a retry loop', () => {
    const now = Date.parse('2026-09-21T12:00:00.000Z')
    const sixHoursAgo = String(now - 6 * 60 * 60 * 1000)

    expect(automaticBackupDelayMs(sixHoursAgo, 24, now)).toBe(18 * 60 * 60 * 1000)
    expect(automaticBackupDelayMs('invalid-timestamp', 24, now)).toBe(24 * 60 * 60 * 1000)
    expect(formatAutomaticBackupTimestamp(sixHoursAgo)).not.toBe('data inválida')
  })

  it('waits for pending documents before creating the automatic backup', async () => {
    const events: string[] = []

    const result = await runAutomaticBackupCycle(
      async () => { events.push('flush') },
      async () => {
        events.push('backup')
        return { createdAt: '2026-09-21T12:00:00.000Z', fileName: 'resumoselect-backup-test.json' }
      },
    )

    expect(events).toEqual(['flush', 'backup'])
    expect(result.fileName).toBe('resumoselect-backup-test.json')
  })
})
