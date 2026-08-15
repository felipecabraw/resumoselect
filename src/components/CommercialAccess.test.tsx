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
  it('collects full name only when creating an account', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{ ...access, errorCode: 'authentication_required' }}
          busy={false}
          checkoutBusy={false}
          hasPendingCheckout={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    expect(container.querySelector('input[autocomplete="name"]')).toBeNull()
    const createAccountTab = [...container.querySelectorAll('button')]
      .find((button) => button.textContent === 'Criar conta')
    act(() => createAccountTab?.click())

    expect(container.querySelector('input[autocomplete="name"]')).not.toBeNull()
    expect(container.textContent).toContain('não solicita nem armazena CPF')
  })

  it('shows local mode without exposing unavailable account forms', () => {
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
            offline: true,
            errorCode: 'supabase_disabled_for_local_development',
          }}
          busy={false}
          checkoutBusy={false}
          hasPendingCheckout={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    expect(container.textContent).toContain('Modo local ativo')
    expect(container.textContent).toContain('Continuar no aplicativo')
    expect(container.querySelector('input[type="email"]')).toBeNull()
    expect(container.querySelector('input[type="password"]')).toBeNull()
  })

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
          checkoutBusy={false}
          hasPendingCheckout={false}
          confirmationEmail="user@example.com"
          message="Digite o código enviado ao seu e-mail."
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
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

  it('keeps commercial plans hidden while the account still has access', () => {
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
          checkoutBusy={false}
          hasPendingCheckout={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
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
    expect(container.textContent).not.toContain('R$ 19,90')
    expect(container.textContent).not.toContain('R$ 159,90')
  })

  it('shows the subscription modal after access expires', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{
            ...access,
            state: 'expired',
            capabilities: capabilitiesFor('expired'),
            userId: 'user-1',
            errorCode: null,
          }}
          busy={false}
          checkoutBusy={false}
          hasPendingCheckout={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    expect(container.textContent).toContain('Continue utilizando o ResumoSelect Pro')
    expect(container.textContent).toContain('Escolha uma assinatura')
    expect(container.textContent).toContain('R$ 19,90')
    expect(container.textContent).toContain('R$ 159,90')
    expect(container.textContent).toContain('em até 12x no cartão')
    expect(container.textContent).toContain('leitura, backup e exportação')
    expect(container.querySelector('button[aria-label="Fechar"]')).toBeNull()
    expect(container.textContent).not.toContain('Sair desta conta')
  })
})
