// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { WebAuthCard } from './WebAuthCard'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

function setField(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
})

function renderCard(mode: 'signIn' | 'signUp' | 'requestReset' | 'updatePassword') {
  container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  const onModeChange = vi.fn()
  const onResetPassword = vi.fn().mockResolvedValue(undefined)
  const onUpdatePassword = vi.fn().mockResolvedValue(undefined)
  act(() => {
    root.render(
      <WebAuthCard
        busy={false}
        error={null}
        googleBusy={false}
        mode={mode}
        onGoogle={vi.fn().mockResolvedValue(undefined)}
        onModeChange={onModeChange}
        onResetPassword={onResetPassword}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
        onUpdatePassword={onUpdatePassword}
      />,
    )
  })
  return { onModeChange, onResetPassword, onUpdatePassword }
}

describe('WebAuthCard recovery states', () => {
  it('offers password recovery from the sign-in state', () => {
    const { onModeChange } = renderCard('signIn')
    const button = [...(container?.querySelectorAll('button') ?? [])]
      .find((item) => item.textContent?.includes('Esqueci minha senha'))
    expect(button).not.toBeUndefined()
    act(() => button?.click())
    expect(onModeChange).toHaveBeenCalledWith('requestReset')
  })

  it('submits the reset request with the entered email', async () => {
    const { onResetPassword } = renderCard('requestReset')
    const email = container?.querySelector<HTMLInputElement>('input[type="email"]')
    expect(email).not.toBeNull()
    act(() => { if (email) setField(email, 'buyer@example.com') })
    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(onResetPassword).toHaveBeenCalledWith('buyer@example.com')
  })

  it('requires two matching passwords in the recovery state', async () => {
    const { onUpdatePassword } = renderCard('updatePassword')
    const fields = [...(container?.querySelectorAll<HTMLInputElement>('input[type="password"]') ?? [])]
    act(() => {
      setField(fields[0], 'safe-password')
      setField(fields[1], 'different-password')
    })
    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(onUpdatePassword).not.toHaveBeenCalled()
    expect(container?.textContent).toContain('As senhas não coincidem')
  })
})
