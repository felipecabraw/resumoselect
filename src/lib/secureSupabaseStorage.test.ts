import { describe, expect, it, vi } from 'vitest'

import {
  createSecureSupabaseStorage,
  type SecureAuthStorageBackend,
} from './secureSupabaseStorage'

function backend(initial: string | null = null) {
  let stored = initial
  const implementation: SecureAuthStorageBackend = {
    load: vi.fn(async () => stored),
    store: vi.fn(async (value) => {
      stored = value
    }),
    clear: vi.fn(async () => {
      stored = null
    }),
  }
  return { implementation, value: () => stored }
}

describe('secure Supabase auth storage', () => {
  it('stores every Supabase key in one versioned native credential', async () => {
    const native = backend()
    const storage = createSecureSupabaseStorage(native.implementation)

    await storage.setItem('auth-token', 'session')
    await storage.setItem('code-verifier', 'verifier')

    expect(await storage.getItem('auth-token')).toBe('session')
    expect(await storage.getItem('code-verifier')).toBe('verifier')
    expect(JSON.parse(native.value() ?? '')).toEqual({
      version: 1,
      entries: {
        'auth-token': 'session',
        'code-verifier': 'verifier',
      },
    })
  })

  it('serializes concurrent writes without losing a storage key', async () => {
    const native = backend()
    const storage = createSecureSupabaseStorage(native.implementation)

    await Promise.all([
      storage.setItem('first', 'one'),
      storage.setItem('second', 'two'),
      storage.setItem('third', 'three'),
    ])

    expect(JSON.parse(native.value() ?? '').entries).toEqual({
      first: 'one',
      second: 'two',
      third: 'three',
    })
  })

  it('clears the native credential only after its last key is removed', async () => {
    const native = backend(JSON.stringify({
      version: 1,
      entries: { first: 'one', second: 'two' },
    }))
    const storage = createSecureSupabaseStorage(native.implementation)

    await storage.removeItem('first')
    expect(native.implementation.clear).not.toHaveBeenCalled()
    expect(await storage.getItem('second')).toBe('two')

    await storage.removeItem('second')
    expect(native.implementation.clear).toHaveBeenCalledOnce()
    expect(await storage.getItem('second')).toBeNull()
  })

  it('treats malformed native data as an empty store', async () => {
    const native = backend('{not-json')
    const storage = createSecureSupabaseStorage(native.implementation)

    expect(await storage.getItem('auth-token')).toBeNull()
    await storage.setItem('auth-token', 'new-session')
    expect(await storage.getItem('auth-token')).toBe('new-session')
  })
})
