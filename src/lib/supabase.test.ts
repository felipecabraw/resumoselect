import { describe, expect, it } from 'vitest'

import { authStorageForRuntime } from './supabase'

describe('Supabase auth storage', () => {
  it('keeps desktop sessions in native storage and web sessions in browser storage', () => {
    const native = { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }
    const browser = { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined }

    expect(authStorageForRuntime(true, native, browser)).toBe(native)
    expect(authStorageForRuntime(false, native, browser)).toBe(browser)
  })
})
