// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CommercialAccessSnapshot } from '../lib/commercialAccess'
import { capabilitiesFor } from '../lib/entitlement'
import { CommercialAccess } from './CommercialAccess'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const access: CommercialAccessSnapshot = {
  state: 'offline_unverified',
  capabilities: capabilitiesFor('offline_unverified'),
  userId: null,
  expiresAt: null,
  offline: false,
  errorCode: 'email_confirmation_required',
}

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
})

describe('CommercialAccess email confirmation', () => {
  it('shows the six-digit code field for an unconfirmed account', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={access}
          busy={false}
          confirmationEmail="user@example.com"
          message="Digite o código enviado ao seu e-mail."
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    const codeInput = container.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')
    expect(codeInput).not.toBeNull()
    expect(codeInput?.maxLength).toBe(6)
    expect(codeInput?.inputMode).toBe('numeric')
    expect(container.textContent).toContain('Enviamos um código de 6 dígitos para user@example.com')
  })

  it('announces the founder promotion without presenting payment', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{
            ...access,
            state: 'launch_free',
            capabilities: capabilitiesFor('launch_free'),
            userId: 'user-1',
            errorCode: null,
          }}
          busy={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    expect(container.textContent).toContain('Acesso gratuito de lançamento')
    expect(container.textContent).toContain('primeiros 50 cadastros recebem acesso vitalício')
    expect(container.textContent).toContain('cobrança permanece desativada')
    expect(container.textContent).not.toContain('Assinar')
    expect(container.textContent).not.toContain('R$')
  })
})
