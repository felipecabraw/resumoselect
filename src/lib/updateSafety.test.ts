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
})
