// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'

import { installProductionInspectionGuards, isInspectionShortcut } from './productionHardening'

let removeGuards: (() => void) | null = null

afterEach(() => {
  removeGuards?.()
  removeGuards = null
})

describe('production inspection guards', () => {
  it('recognizes common DevTools shortcuts without blocking regular copy', () => {
    expect(isInspectionShortcut(new KeyboardEvent('keydown', { key: 'F12' }))).toBe(true)
    expect(isInspectionShortcut(new KeyboardEvent('keydown', { key: 'I', ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(isInspectionShortcut(new KeyboardEvent('keydown', { key: 'C', ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(isInspectionShortcut(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true }))).toBe(false)
  })

  it('blocks the context menu and inspection keys when production guards are enabled', () => {
    removeGuards = installProductionInspectionGuards(true)
    const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    const devtoolsKey = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      key: 'I',
      shiftKey: true,
    })

    window.dispatchEvent(contextMenu)
    window.dispatchEvent(devtoolsKey)

    expect(contextMenu.defaultPrevented).toBe(true)
    expect(devtoolsKey.defaultPrevented).toBe(true)
  })

  it('keeps creator development builds unrestricted', () => {
    removeGuards = installProductionInspectionGuards(false)
    const contextMenu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })

    window.dispatchEvent(contextMenu)

    expect(contextMenu.defaultPrevented).toBe(false)
  })
})
