// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CommercialAccessSnapshot } from '../lib/commercialAccess'
import { capabilitiesFor } from '../lib/entitlement'
import type { CheckoutUiState } from '../lib/payments'
import type { SubscriptionSummary } from '../lib/subscriptions'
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

function renderExpiredPaymentState(checkoutState: CheckoutUiState) {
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
        checkoutBusy={checkoutState.phase !== 'idle'}
        checkoutState={checkoutState}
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
}

const activeSubscription: SubscriptionSummary = {
  lifecycle: 'active',
  planCode: 'resumoselect_pro_30d',
  amountCents: 1990,
  currency: 'BRL',
  lastPaymentAt: '2026-08-25T13:01:48.000Z',
  nextPaymentAt: '2026-09-25T13:01:48.000Z',
  accessUntil: '2026-10-01T12:00:37.000Z',
  cancelledAt: null,
  canCancel: true,
  canResume: false,
}

function renderActiveSubscription(
  subscription: SubscriptionSummary = activeSubscription,
  onCancelSubscription = vi.fn().mockResolvedValue(undefined),
  onResumeSubscription = vi.fn().mockResolvedValue(undefined),
  onChooseAnnual = vi.fn().mockResolvedValue(undefined),
) {
  container = window.document.createElement('div')
  window.document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  act(() => {
    root.render(
      <CommercialAccess
        access={{
          ...access,
          state: 'active',
          capabilities: capabilitiesFor('active'),
          userId: 'user-1',
          expiresAt: subscription.accessUntil,
          errorCode: null,
        }}
        busy={false}
        checkoutBusy={false}
        checkoutState={{
          plan: 'monthly',
          phase: 'payment_pending',
          message: 'O Mercado Pago ainda está processando a primeira cobrança.',
        }}
        hasPendingCheckout
        subscription={subscription}
        subscriptionBusy={false}
        confirmationEmail={null}
        message={null}
        onCancelConfirmation={vi.fn()}
        onCancelSubscription={onCancelSubscription}
        onResumeSubscription={onResumeSubscription}
        onChooseAnnual={onChooseAnnual}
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
  const manageSubscription = [...container.querySelectorAll('button')]
    .find((button) => button.textContent?.includes('Gerenciar assinatura'))
  act(() => manageSubscription?.click())
  return { onCancelSubscription, onResumeSubscription, onChooseAnnual }
}

describe('CommercialAccess email confirmation', () => {
  it('opens the password recovery form from sign-in', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{ ...access, errorCode: 'authentication_required' }}
          busy={false}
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

    const forgot = [...container.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Esqueci minha senha'))
    expect(forgot).not.toBeUndefined()
    act(() => forgot?.click())

    expect(container.textContent).toContain('Recupere o acesso à sua conta')
    expect(container.querySelector('button[type="submit"]')).not.toBeNull()
  })

  it('submits the password recovery form with the entered email', async () => {
    const onRequestPasswordReset = vi.fn().mockResolvedValue(undefined)
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{ ...access, errorCode: 'authentication_required' }}
          busy={false}
          hasPendingCheckout={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
          onRequestPasswordReset={onRequestPasswordReset}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })
    const forgot = [...container.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Esqueci minha senha'))
    act(() => forgot?.click())
    const email = container.querySelector<HTMLInputElement>('input[type="email"]')
    expect(email).not.toBeNull()
    act(() => {
      if (email) {
        email.value = ' USER@Example.COM '
        email.dispatchEvent(new Event('input', { bubbles: true }))
        email.dispatchEvent(new Event('change', { bubbles: true }))
      }
    })
    const form = container.querySelector('form')
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(onRequestPasswordReset).toHaveBeenCalledWith('USER@Example.COM')
  })

  it('shows the new-password form for a recovery callback', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{ ...access, userId: 'user-1', errorCode: null }}
          busy={false}
          hasPendingCheckout={false}
          confirmationEmail={null}
          message={null}
          onCancelConfirmation={vi.fn()}
          onClose={vi.fn()}
          onOpen={vi.fn()}
          onRefresh={vi.fn()}
          onPurchase={vi.fn()}
          onCheckPayment={vi.fn()}
          onRequestPasswordReset={vi.fn()}
          onUpdatePassword={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          passwordRecovery
          open
        />,
      )
    })

    expect(container.textContent).toContain('Escolha uma nova senha')
    expect(container.querySelectorAll('input[type="password"]').length).toBe(2)
  })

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
    const mounted = container!
    const createAccountTab = [...mounted.querySelectorAll('button')]
      .find((button) => button.textContent === 'Criar conta')
    act(() => createAccountTab?.click())

    expect(container.querySelector('input[autocomplete="name"]')).not.toBeNull()
    expect(container.textContent).toContain('não solicita nem armazena CPF')
  })

  it('does not create an account when the password confirmation differs', async () => {
    const onSignUp = vi.fn().mockResolvedValue(undefined)
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{ ...access, errorCode: 'authentication_required' }}
          busy={false}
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
          onSignUp={onSignUp}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    const mounted = container!
    const createAccountTab = [...mounted.querySelectorAll('button')]
      .find((button) => button.textContent === 'Criar conta')
    act(() => createAccountTab?.click())
    const fields = [...mounted.querySelectorAll<HTMLInputElement>('input[type="password"]')]
    expect(fields).toHaveLength(2)
    act(() => {
      setField(fields[0], 'senha-segura')
      setField(fields[1], 'senha-diferente')
    })
    await act(async () => {
      mounted.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    expect(onSignUp).not.toHaveBeenCalled()
    expect(mounted.textContent).toContain('As senhas não coincidem')

    act(() => setField(fields[1], 'senha-segura'))
    await act(async () => {
      mounted.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })
    expect(onSignUp).toHaveBeenCalledOnce()
  })

  it('offers Google sign-in alongside the password form', () => {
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
          onGoogleSignIn={vi.fn()}
          onResendConfirmation={vi.fn()}
          onSignIn={vi.fn()}
          onSignOut={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          open
        />,
      )
    })

    expect(container.textContent).toContain('Continuar com Google')
    const googleButton = container.querySelector('button[data-auth-provider="google"]')
    expect(googleButton).not.toBeNull()
    expect(googleButton?.querySelectorAll('.google-wordmark-letter')).toHaveLength(6)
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

  it('opens commercial plans from the account profile while access is active', () => {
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

    const manageSubscription = [...container.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Gerenciar assinatura'))
    expect(manageSubscription).not.toBeUndefined()
    act(() => manageSubscription?.click())

    expect(container.textContent).toContain('Planos e assinatura')
    expect(container.textContent).toContain('R$ 19,90')
    expect(container.textContent).toContain('R$ 159,90')
  })

  it('shows the active subscription period in the account profile', () => {
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()

    act(() => {
      root.render(
        <CommercialAccess
          access={{
            ...access,
            state: 'active',
            capabilities: capabilitiesFor('active'),
            userId: 'user-1',
            expiresAt: '2026-12-31T12:00:00.000Z',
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

    expect(container.textContent).toContain('Assinatura válida até')
    expect(container.textContent).toContain('Gerenciar assinatura')
  })

  it('offers a direct link to manage payment on the web portal', () => {
    const onOpenWebPortal = vi.fn()
    container = window.document.createElement('div')
    window.document.body.append(container)
    const root = createRoot(container)
    unmount = () => root.unmount()
    act(() => {
      root.render(
        <CommercialAccess
          access={{
            ...access,
            state: 'active',
            capabilities: capabilitiesFor('active'),
            userId: 'user-1',
            expiresAt: '2026-10-01T12:00:00.000Z',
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
          onOpenWebPortal={onOpenWebPortal}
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
    const link = [...container.querySelectorAll('button')]
      .find((button) => button.textContent?.includes('Gerenciar pagamentos no site'))
    expect(link).not.toBeUndefined()
    act(() => link?.click())
    expect(onOpenWebPortal).toHaveBeenCalledOnce()
  })

  it('shows the confirmed plan and billing dates instead of stale pending copy', () => {
    renderActiveSubscription()

    expect(container?.textContent).toContain('Assinatura confirmada')
    expect(container?.textContent).toContain('Plano mensal')
    expect(container?.textContent).toContain('R$')
    expect(container?.textContent).toContain('19,90')
    expect(container?.textContent).toContain('Próxima cobrança')
    expect(container?.textContent).toContain('25/09/2026')
    expect(container?.textContent).toContain('Acesso garantido até')
    expect(container?.textContent).toContain('01/10/2026')
    expect(container?.textContent).not.toContain('Assinatura autorizada')
    expect(container?.textContent).not.toContain('processando a primeira cobrança')
  })

  it('requires acknowledgement and a second confirmation to cancel renewal', async () => {
    const { onCancelSubscription } = renderActiveSubscription()
    const firstStep = [...(container?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.includes('Cancelar renovação'))
    act(() => firstStep?.click())

    expect(container?.textContent).toContain('Você continuará com acesso até 01/10/2026')
    const confirm = [...(container?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.includes('Confirmar cancelamento')) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)

    const acknowledgement = container?.querySelector<HTMLInputElement>(
      'input[name="subscription-cancellation-acknowledgement"]',
    )
    act(() => acknowledgement?.click())
    expect(confirm.disabled).toBe(false)

    await act(async () => {
      confirm.click()
      await Promise.resolve()
    })
    expect(onCancelSubscription).toHaveBeenCalledOnce()
  })

  it('shows cancelled renewal without shortening the paid access period', () => {
    const actions = renderActiveSubscription({
      ...activeSubscription,
      lifecycle: 'cancellation_scheduled',
      nextPaymentAt: null,
      cancelledAt: '2026-08-26T10:00:00.000Z',
      canCancel: false,
      canResume: true,
    })

    expect(container?.textContent).toContain('Renovação pausada')
    expect(container?.textContent).toContain('Não haverá cobrança enquanto estiver pausada')
    expect(container?.textContent).toContain('Acesso garantido até')
    expect(container?.textContent).toContain('01/10/2026')
    expect(container?.textContent).toContain('Reativar assinatura mensal')
    expect(container?.textContent).toContain('Escolher plano anual')
    expect(container?.textContent).not.toContain('Cancelar renovação')

    const resume = [...(container?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.includes('Reativar assinatura mensal'))
    const annual = [...(container?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.includes('Escolher plano anual'))
    act(() => resume?.click())
    act(() => annual?.click())
    expect(actions.onResumeSubscription).toHaveBeenCalledOnce()
    expect(actions.onChooseAnnual).toHaveBeenCalledOnce()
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
    expect(container.textContent).toContain('Planos e assinatura')
    expect(container.textContent).toContain('R$ 19,90')
    expect(container.textContent).toContain('R$ 159,90')
    expect(container.textContent).toContain('em até 12x no cartão')
    expect(container.textContent).toContain('cobrança recorrente no cartão')
    expect(container.textContent).toContain('Sem renovação automática.')
    expect(container.textContent).toContain('leitura, backup e exportação')
    expect(container.querySelector('.access-dialog-logo')).not.toBeNull()
    expect(container.querySelector('.access-plan-trust')).not.toBeNull()
    expect(container.querySelector('.access-plan-recommendation')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Fechar"]')).toBeNull()
    expect(container.textContent).not.toContain('Sair desta conta')
  })

  it('shows processing only on the selected monthly plan', () => {
    renderExpiredPaymentState({ plan: 'monthly', phase: 'preparing', message: null })

    const buttons = [...(container?.querySelectorAll('.access-plan-grid button') ?? [])]
    expect(buttons[0]?.textContent).toContain('Preparando pagamento')
    expect(buttons[1]?.textContent).toContain('Comprar plano anual')
    expect(buttons[1]?.textContent).not.toContain('Preparando')
  })

  it('shows processing only on the selected annual plan', () => {
    renderExpiredPaymentState({ plan: 'annual', phase: 'preparing', message: null })

    const buttons = [...(container?.querySelectorAll('.access-plan-grid button') ?? [])]
    expect(buttons[0]?.textContent).toContain('Assinar plano mensal')
    expect(buttons[0]?.textContent).not.toContain('Abrindo')
    expect(buttons[1]?.textContent).toContain('Abrindo checkout')
  })
})
