import { useCallback, useEffect, useRef, useState } from 'react'

type Props = {
  label: string
  value: string | null
  onChange: (value: string | null) => void
  allowClear?: boolean
  onRecordingChange?: (recording: boolean) => void
}

const modifierLabels = [
  ['ctrlKey', 'Ctrl'],
  ['altKey', 'Alt'],
  ['shiftKey', 'Shift'],
  ['metaKey', 'Win'],
] as const

function keyLabel(event: KeyboardEvent) {
  const code = event.code
  if (/^Key[A-Z]$/u.test(code)) return code.slice(3)
  if (/^Digit\d$/u.test(code)) return code.slice(5)
  if (/^F\d{1,2}$/u.test(code)) return code

  const labels: Record<string, string> = {
    Backquote: '`',
    Backslash: '\\',
    BracketLeft: '[',
    BracketRight: ']',
    Comma: ',',
    Equal: '=',
    Minus: '-',
    Period: '.',
    Quote: "'",
    Semicolon: ';',
    Slash: '/',
    Space: 'Espaço',
    Enter: 'Enter',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Escape: 'Esc',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
  }

  return labels[code] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key)
}

function modifierLabel(event: KeyboardEvent | MouseEvent) {
  return modifierLabels
    .filter(([property]) => Boolean(event[property as keyof typeof event]))
    .map(([, label]) => label)
}

function mouseLabel(event: MouseEvent) {
  const button = event.button === 1
    ? 'Mouse: Middle'
    : event.button === 3
      ? 'Mouse: Button 4'
      : event.button === 4
        ? 'Mouse: Button 5'
        : null
  if (!button) return null
  return [...modifierLabel(event), button].join(' + ')
}

export function ShortcutRecorder({ label, value, onChange, allowClear = false, onRecordingChange }: Props) {
  const [recording, setRecording] = useState(false)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const recordingRef = useRef(false)

  const updateRecording = useCallback((next: boolean) => {
    if (recordingRef.current === next) return
    recordingRef.current = next
    setRecording(next)
    onRecordingChange?.(next)
  }, [onRecordingChange])

  useEffect(() => () => {
    if (recordingRef.current) onRecordingChange?.(false)
  }, [onRecordingChange])

  useEffect(() => {
    if (!recording) return undefined

    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        updateRecording(false)
        return
      }
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      const shortcut = [...modifierLabel(event), keyLabel(event)].join(' + ')
      event.preventDefault()
      event.stopPropagation()
      onChange(shortcut)
      updateRecording(false)
    }

    const handleWindowMouseDown = (event: MouseEvent) => {
      if (event.target !== buttonRef.current && !buttonRef.current?.contains(event.target as Node)) return
      const shortcut = mouseLabel(event)
      if (!shortcut) return
      event.preventDefault()
      event.stopPropagation()
      onChange(shortcut)
      updateRecording(false)
    }

    window.addEventListener('keydown', handleWindowKeyDown, true)
    window.addEventListener('mousedown', handleWindowMouseDown, true)
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown, true)
      window.removeEventListener('mousedown', handleWindowMouseDown, true)
    }
  }, [onChange, recording, updateRecording])

  const displayValue = value
    ? value.replace('Mouse: Middle', 'Rodinha do mouse').replace('Mouse: Button 4', 'Botão 4 do mouse').replace('Mouse: Button 5', 'Botão 5 do mouse')
    : 'Clique para gravar'

  return (
    <div className={`shortcut-recorder${recording ? ' is-recording' : ''}`}>
      <span>{label}</span>
      <button
        ref={buttonRef}
        type="button"
        className="shortcut-recorder-button"
        aria-label={`${label}: ${displayValue}`}
        aria-pressed={recording}
        onClick={() => updateRecording(true)}
        onBlur={() => updateRecording(false)}
      >
        <kbd>{recording ? 'Pressione teclas ou mouse…' : displayValue}</kbd>
      </button>
      {allowClear && value && (
        <button
          type="button"
          className="shortcut-recorder-clear"
          aria-label={`Limpar ${label.toLowerCase()}`}
          onClick={() => {
            updateRecording(false)
            onChange(null)
          }}
        >
          Limpar
        </button>
      )}
    </div>
  )
}
