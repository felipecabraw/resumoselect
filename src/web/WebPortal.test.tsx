// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => {
  const session = {
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    user: { id: 'user-1', email: 'buyer@example.com', user_metadata: { full_name: 'Buyer' } },
  }
  const auth = {
    session: null as typeof session | null,
    getSession: vi.fn(async () => ({ data: { session: auth.session }, error: null })),
    setSession: vi.fn(async (nextSession: Pick<typeof session, 'access_token' | 'refresh_token'>) => {
      auth.session = { ...session, ...nextSession }
      return { data: { session: auth.session }, error: null }
    }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    verifyOtp: vi.fn(),
    resend: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
  }
  const recoveryAuth = {
    session: null as typeof session | null,
    getSession: vi.fn(async () => ({ data: { session: recoveryAuth.session }, error: null })),
    resetPasswordForEmail: vi.fn(),
  }
  const functions = {
    invoke: vi.fn(async (name: string) => name === 'start-trial'
      ? { data: { state: 'trialing', expires_at: '2026-09-05T12:00:00.000Z' }, error: null }
      : { data: { subscription: null, one_time_payment: null }, error: null }),
  }
  let currentEntitlement: {
    state: string
    valid_until: string | null
    grace_until: string | null
  } | null = null
  const payment = {
    status: vi.fn(),
  }
  const subscription = {
    billingStatus: vi.fn(async () => ({ subscription: null, oneTimePayment: null })),
    cancel: vi.fn(),
    resume: vi.fn(),
  }
  const schema = vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        maybeSingle: vi.fn(async () => ({ data: currentEntitlement, error: null })),
      })),
    })),
  }))
  return {
    auth,
    recoveryAuth,
    recoveryCallback: false,
    get entitlement() { return currentEntitlement },
    set entitlement(value) { currentEntitlement = value },
    functions,
    payment,
    schema,
    session,
    subscription,
  }
})

vi.mock('../lib/supabase', () => ({
  getSupabaseClient: () => ({ auth: state.auth, functions: state.functions, schema: state.schema }),
  getSupabaseRecoveryClient: () => ({ auth: state.recoveryAuth }),
}))

vi.mock('../lib/googleAuth', () => ({
  createGoogleAuthCallbackRunner: () => vi.fn().mockResolvedValue(null),
  hasGoogleAuthCallbackCode: () => false,
  hasPasswordRecoveryCallback: () => state.recoveryCallback,
  startGoogleAuth: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../lib/payments', () => ({
  PaymentService: class {
    status = state.payment.status
  },
}))

vi.mock('../lib/subscriptions', () => ({
  SubscriptionService: class {
    billingStatus = state.subscription.billingStatus
    cancel = state.subscription.cancel
    resume = state.subscription.resume
  },
}))

vi.mock('../landing/LandingPage', () => ({ LandingPage: () => <div data-testid="landing" /> }))
vi.mock('./WebCheckout', () => ({
  WebCheckout: (props: { onBack: () => void; onComplete: (orderId: string) => Promise<void> }) => (
    <div>
      <button data-testid="complete-checkout" onClick={() => { void props.onComplete('order-1') }} type="button">Concluir checkout</button>
      <button data-testid="back-to-account" onClick={props.onBack} type="button">Voltar</button>
    </div>
  ),
}))

import { WebPortal } from './WebPortal'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

function setField(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function renderPortal(hash: string) {
  window.history.replaceState({}, '', '/')
  window.location.hash = hash
  container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  act(() => { root.render(<WebPortal />) })
}

function renderRecoveryCallback() {
  window.history.replaceState(
    {},
    '',
    '/auth/callback?flow=recovery',
  )
  container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  act(() => { root.render(<WebPortal />) })
}

beforeEach(() => {
  state.auth.session = null
  state.recoveryAuth.session = null
  state.recoveryCallback = false
  state.entitlement = null
  state.auth.signUp.mockReset()
  state.auth.signInWithPassword.mockReset()
  state.auth.verifyOtp.mockReset()
  state.auth.resend.mockReset()
  state.auth.getSession.mockClear()
  state.auth.setSession.mockClear()
  state.auth.onAuthStateChange.mockClear()
  state.recoveryAuth.getSession.mockClear()
  state.recoveryAuth.resetPasswordForEmail.mockReset()
  state.functions.invoke.mockReset().mockImplementation(async (name: string) => name === 'start-trial'
    ? { data: { state: 'trialing', expires_at: '2026-09-05T12:00:00.000Z' }, error: null }
    : { data: { subscription: null, one_time_payment: null }, error: null })
  state.payment.status.mockReset()
  state.subscription.billingStatus.mockClear()
  window.history.replaceState({}, '', '/')
  window.location.hash = ''
})

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
})

describe('WebPortal', () => {
  it('requests recovery through the implicit-flow client', async () => {
    state.recoveryAuth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })
    renderPortal('#/entrar')
    await flush()

    act(() => { container?.querySelector<HTMLButtonElement>('.web-auth-recovery-link')?.click() })
    const email = container?.querySelector<HTMLInputElement>('input[type="email"]')
    expect(email).not.toBeNull()
    act(() => { if (email) setField(email, 'buyer@example.com') })
    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(state.recoveryAuth.resetPasswordForEmail).toHaveBeenCalledWith(
      'buyer@example.com',
      { redirectTo: `${window.location.origin}/auth/callback?flow=recovery` },
    )
    expect(state.auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('transfers an implicit recovery session without a PKCE verifier', async () => {
    state.recoveryCallback = true
    state.recoveryAuth.session = state.session
    renderRecoveryCallback()
    await flush()
    await flush()

    expect(state.recoveryAuth.getSession).toHaveBeenCalled()
    expect(state.auth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    })
  })

  it('does not block recovery when account hydration is unavailable', async () => {
    state.recoveryCallback = true
    state.recoveryAuth.session = state.session
    state.functions.invoke.mockRejectedValue(new Error('commercial service unavailable'))
    renderRecoveryCallback()
    await flush()

    expect(state.auth.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    })
    expect(state.functions.invoke).not.toHaveBeenCalled()
    expect(container?.textContent).not.toContain('Não foi possível carregar sua conta')
  })

  it('guides a newly created account through email confirmation', async () => {
    state.auth.signUp.mockResolvedValue({
      data: { user: { id: 'user-1' }, session: null },
      error: null,
    })
    state.auth.verifyOtp.mockImplementation(async () => {
      state.auth.session = state.session
      return { data: { user: state.session.user, session: state.session }, error: null }
    })

    renderPortal('#/criar-conta')
    await flush()

    const email = container?.querySelector<HTMLInputElement>('input[type="email"]')
    const name = container?.querySelector<HTMLInputElement>('input[autocomplete="name"]')
    const passwords = [...(container?.querySelectorAll<HTMLInputElement>('input[type="password"]') ?? [])]
    expect(email).not.toBeNull()
    expect(name).not.toBeNull()
    expect(passwords).toHaveLength(2)
    act(() => {
      if (email) setField(email, 'buyer@example.com')
      if (name) setField(name, 'Buyer')
      setField(passwords[0], 'safe-password')
      setField(passwords[1], 'safe-password')
    })
    await flush()
    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(container?.textContent).toContain('Confirme seu e-mail')
    const code = container?.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')
    expect(code).not.toBeNull()
    act(() => { if (code) setField(code, '123456') })
    await flush()
    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(state.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'buyer@example.com',
      token: '123456',
      type: 'signup',
    })
    expect(window.location.hash).toBe('#/conta')
  })

  it('keeps an annual pending payment visible and lets the account recheck it', async () => {
    state.auth.session = state.session
    state.entitlement = {
      state: 'active',
      valid_until: '2026-09-29T12:00:00.000Z',
      grace_until: null,
    }
    state.payment.status
      .mockResolvedValueOnce({
        orderId: 'order-1',
        status: 'pending',
        productCode: 'resumoselect_pro_365d',
        amountCents: 15990,
        currency: 'BRL',
        approvedAt: null,
        accessUntil: null,
        updatedAt: '2026-08-29T12:00:00.000Z',
      })
      .mockResolvedValueOnce({
        orderId: 'order-1',
        status: 'approved',
        productCode: 'resumoselect_pro_365d',
        amountCents: 15990,
        currency: 'BRL',
        approvedAt: '2026-08-29T12:05:00.000Z',
        accessUntil: '2027-08-29T12:05:00.000Z',
        updatedAt: '2026-08-29T12:05:00.000Z',
      })

    renderPortal('#/assinar?plan=annual')
    await flush()
    expect(state.functions.invoke).not.toHaveBeenCalledWith('start-trial', expect.anything())
    act(() => { container?.querySelector<HTMLButtonElement>('[data-testid="complete-checkout"]')?.click() })
    await flush()
    act(() => { container?.querySelector<HTMLButtonElement>('[data-testid="back-to-account"]')?.click() })
    await flush()

    expect(container?.textContent).toContain('Pagamento anual em análise')
    const check = [...(container?.querySelectorAll('button') ?? [])]
      .find((button) => button.textContent?.includes('Verificar pagamento'))
    expect(check).not.toBeUndefined()
    act(() => check?.click())
    await flush()
    expect(state.payment.status).toHaveBeenCalledTimes(2)
  })
})
