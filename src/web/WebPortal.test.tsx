// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => {
  const session = {
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    user: { id: 'user-1', email: 'estudante@example.com', user_metadata: { full_name: 'Estudante' } },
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
  return {
    auth,
    recoveryAuth,
    recoveryCallback: false,
    session,
  }
})

vi.mock('../lib/supabase', () => ({
  getSupabaseClient: () => ({ auth: state.auth }),
  getSupabaseRecoveryClient: () => ({ auth: state.recoveryAuth }),
}))

vi.mock('../lib/googleAuth', () => ({
  createGoogleAuthCallbackRunner: () => vi.fn().mockResolvedValue(null),
  hasGoogleAuthCallbackCode: () => false,
  hasPasswordRecoveryCallback: () => state.recoveryCallback,
  startGoogleAuth: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../lib/suggestions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/suggestions')>()
  return {
    ...actual,
    submitStudentSuggestion: vi.fn(async (input: { category: string; message: string; planLabel?: string }) => ({
      id: 'sugg-1',
      userId: 'user-1',
      userEmail: 'estudante@example.com',
      planLabel: input.planLabel ?? 'Gratuito (MIT)',
      category: input.category,
      message: input.message,
      status: 'received',
      createdAt: '2026-12-30T19:45:00Z',
    })),
  }
})

vi.mock('../landing/LandingPage', () => ({ LandingPage: () => <div data-testid="landing" /> }))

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
  window.history.replaceState({}, '', '/auth/callback?flow=recovery')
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
  state.auth.signUp.mockReset()
  state.auth.signInWithPassword.mockReset()
  state.auth.verifyOtp.mockReset()
  state.auth.resend.mockReset()
  state.auth.getSession.mockClear()
  state.auth.setSession.mockClear()
  state.auth.onAuthStateChange.mockClear()
  state.recoveryAuth.getSession.mockClear()
  state.recoveryAuth.resetPasswordForEmail.mockReset()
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
    act(() => { if (email) setField(email, 'estudante@example.com') })
    await act(async () => {
      container?.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(state.recoveryAuth.resetPasswordForEmail).toHaveBeenCalledWith(
      'estudante@example.com',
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
      if (email) setField(email, 'estudante@example.com')
      if (name) setField(name, 'Estudante')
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
      email: 'estudante@example.com',
      token: '123456',
      type: 'signup',
    })
    expect(window.location.hash).toBe('#/conta')
  })

  it('renders Option B 4-tab Área do aluno with MIT license, real Pro gallery, profile, suggestions, FAQ and Pix', async () => {
    state.auth.session = state.session
    renderPortal('#/conta')
    await flush()

    // Tab 1: Assinatura & Recursos (default)
    const billingText = container?.textContent ?? ''
    expect(billingText).toContain('Licença MIT')
    expect(billingText).toContain('Conectado ao app Windows')
    expect(billingText).toContain('Configuração da assinatura & pagamento')
    expect(billingText).toContain('Método de pagamento')
    expect(billingText).toContain('Mentor & Edital Verticalizado')
    expect(container?.querySelectorAll('.web-pro-shot-card')).toHaveLength(4)
    expect(billingText).not.toContain('Mercado Pago')

    // Tab 2: Meus Dados
    const tabs = [...(container?.querySelectorAll<HTMLButtonElement>('.web-account-tabs button[role="tab"]') ?? [])]
    expect(tabs).toHaveLength(4)
    act(() => { tabs[1]?.click() })
    await flush()
    expect(container?.textContent).toContain('Dados do usuário')
    expect(container?.textContent).toContain('Enviar link para trocar senha')

    // Tab 3: Atualizações & Sugestões
    act(() => { tabs[2]?.click() })
    await flush()
    expect(container?.textContent).toContain('Painel de atualizações')
    expect(container?.textContent).toContain('Campo de sugestões')

    // Tab 4: FAQ & Contatos (with voluntary Pix support)
    act(() => { tabs[3]?.click() })
    await flush()
    const helpText = container?.textContent ?? ''
    expect(helpText).toContain('Perguntas frequentes (FAQ) e Contatos')
    expect(helpText).toContain('@servidor_ia_br')
    expect(helpText).toContain('27b63cef-f146-4ce0-aacf-0590e7f4a13d')
  })
})
