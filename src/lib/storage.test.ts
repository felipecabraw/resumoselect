// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'

import type { AppPreferences } from '../types'
import {
  clearPendingCheckoutId,
  loadLocalPreferences,
  loadPendingCheckoutId,
  savePendingCheckoutId,
} from './storage'

const defaults: AppPreferences = {
  shortcuts: {
    text: 'Alt + A',
    image: 'Alt + S',
    topic: 'Alt + Q',
    undo: 'Alt + Z',
    alternatives: {
      text: 'Mouse: Middle',
      image: null,
      topic: null,
      undo: null,
    },
  },
  shortcutsEnabled: true,
  topicStyle: 'numeric',
  zoom: 100,
  showSidebar: true,
  showInspector: true,
  theme: 'system',
}

afterEach(() => {
  window.localStorage.clear()
})

describe('preference migration', () => {
  it('enables shortcuts by default for preferences saved by older versions', () => {
    window.localStorage.setItem('resumoselect.preferences', JSON.stringify({
      shortcuts: {
        text: defaults.shortcuts.text,
        image: defaults.shortcuts.image,
        topic: defaults.shortcuts.topic,
        undo: defaults.shortcuts.undo,
      },
      theme: 'dark',
    }))

    const preferences = loadLocalPreferences(defaults)

    expect(preferences.shortcutsEnabled).toBe(true)
    expect(preferences.theme).toBe('dark')
    expect(preferences.shortcuts.alternatives.text).toBe('Mouse: Middle')
  })
})

describe('pending checkout persistence', () => {
  it('persists and clears the current checkout order for automatic reconciliation', () => {
    const orderId = '10000000-0000-4000-8000-000000000001'

    expect(loadPendingCheckoutId()).toBeNull()
    expect(savePendingCheckoutId(orderId)).toBe(true)
    expect(loadPendingCheckoutId()).toBe(orderId)

    expect(clearPendingCheckoutId()).toBe(true)
    expect(loadPendingCheckoutId()).toBeNull()
  })

  it('ignores malformed pending checkout values', () => {
    window.localStorage.setItem('resumoselect.pending-checkout', 'not-an-order')

    expect(loadPendingCheckoutId()).toBeNull()
  })
})
