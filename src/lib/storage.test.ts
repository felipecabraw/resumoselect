// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'

import type { AppPreferences } from '../types'
import { loadLocalPreferences } from './storage'

const defaults: AppPreferences = {
  shortcuts: {
    text: 'Alt + A',
    image: 'Alt + S',
    topic: 'Alt + Q',
    undo: 'Alt + Z',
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
      shortcuts: defaults.shortcuts,
      theme: 'dark',
    }))

    const preferences = loadLocalPreferences(defaults)

    expect(preferences.shortcutsEnabled).toBe(true)
    expect(preferences.theme).toBe('dark')
  })
})
