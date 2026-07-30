const inspectionKeys = new Set(['i', 'j', 'c'])

export function isInspectionShortcut(event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'>) {
  const key = event.key.toLocaleLowerCase('en-US')
  if (key === 'f12') return true
  if (event.ctrlKey && event.shiftKey && inspectionKeys.has(key)) return true
  if (event.metaKey && event.altKey && inspectionKeys.has(key)) return true
  return (event.ctrlKey || event.metaKey) && key === 'u'
}

export function installProductionInspectionGuards(enabled = import.meta.env.PROD) {
  if (!enabled) return () => undefined

  const blockContextMenu = (event: MouseEvent) => {
    event.preventDefault()
  }
  const blockInspectionShortcuts = (event: KeyboardEvent) => {
    if (!isInspectionShortcut(event)) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  window.addEventListener('contextmenu', blockContextMenu, { capture: true })
  window.addEventListener('keydown', blockInspectionShortcuts, { capture: true })

  return () => {
    window.removeEventListener('contextmenu', blockContextMenu, { capture: true })
    window.removeEventListener('keydown', blockInspectionShortcuts, { capture: true })
  }
}
