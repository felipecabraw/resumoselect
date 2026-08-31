import { describe, expect, it, vi } from 'vitest'

import { prepareForUpdate } from './updateSafety'

describe('prepareForUpdate', () => {
  it('flushes pending edits before creating the safety backup', async () => {
    const order: string[] = []
    const result = await prepareForUpdate({
      hasDocuments: true,
      flush: vi.fn(async () => { order.push('flush') }),
      backup: vi.fn(async () => { order.push('backup'); return { createdAt: '2026-07-22', fileName: 'backup.json' } }),
    })

    expect(order).toEqual(['flush', 'backup'])
    expect(result?.fileName).toBe('backup.json')
  })

  it('does not create an empty backup when there are no documents', async () => {
    const backup = vi.fn()
    await prepareForUpdate({ hasDocuments: false, flush: vi.fn(async () => undefined), backup })
    expect(backup).not.toHaveBeenCalled()
  })

  it('uses the in-memory recovery snapshot when persistence is unavailable', async () => {
    const backup = vi.fn(async () => ({ createdAt: '2026-07-26', fileName: 'recovery.json' }))
    const result = await prepareForUpdate({
      hasDocuments: true,
      flush: vi.fn(async () => { throw new Error('license_access_denied:expired') }),
      backup,
    })

    expect(backup).toHaveBeenCalledOnce()
    expect(result?.fileName).toBe('recovery.json')
  })

  it('preserves a flush failure when there is nothing to back up', async () => {
    const failure = new Error('database_unavailable')
    await expect(prepareForUpdate({
      hasDocuments: false,
      flush: vi.fn(async () => { throw failure }),
      backup: vi.fn(),
    })).rejects.toBe(failure)
  })

  it('does not mask an unexpected flush failure when documents exist', async () => {
    const failure = new Error('database_locked')
    const backup = vi.fn(async () => ({ createdAt: '2026-07-26', fileName: 'recovery.json' }))

    await expect(prepareForUpdate({
      hasDocuments: true,
      flush: vi.fn(async () => { throw failure }),
      backup,
    })).rejects.toBe(failure)
    expect(backup).not.toHaveBeenCalled()
  })
})
