import { describe, expect, it, vi } from 'vitest'
import { protectBeforeClose } from './closeSafety'

describe('close protection', () => {
  it('does not create recovery when saving succeeds', async () => {
    const recover = vi.fn()
    await protectBeforeClose(async () => {}, recover)
    expect(recover).not.toHaveBeenCalled()
  })
  it('allows closing after a successful recovery', async () => {
    const recover = vi.fn().mockResolvedValue({})
    await protectBeforeClose(async () => { throw Error('disk') }, recover)
    expect(recover).toHaveBeenCalledOnce()
  })
  it('blocks closing when saving and recovery fail', async () => {
    await expect(protectBeforeClose(async () => { throw Error('disk') }, async () => { throw Error('full') })).rejects.toThrow('full')
  })
})
