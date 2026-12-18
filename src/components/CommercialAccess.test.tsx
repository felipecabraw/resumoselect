// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { capabilitiesFor } from '../lib/entitlement'
import { CommercialAccess } from './CommercialAccess'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let root: Root | null = null

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  container?.remove()
  container = null
})

describe('CommercialAccess (optional free cloud-sync account)', () => {
  it('renders nothing when closed and shows no paid plans or checkout', () => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <CommercialAccess
          access={{
            state: 'launch_free',
            capabilities: capabilitiesFor('launch_free'),
            userId: null,
            expiresAt: null,
            offline: false,
            errorCode: null,
          }}
          open={false}
          busy={false}
          message={null}
          confirmationEmail={null}
          onClose={vi.fn()}
          onSignIn={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          onResendConfirmation={vi.fn()}
          onCancelConfirmation={vi.fn()}
          onSignOut={vi.fn()}
        />,
      )
    })

    expect(container.textContent).toBe('')
  })

  it('offers optional cloud sync sign-in without any plans, prices, or Mercado Pago references', () => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <CommercialAccess
          access={{
            state: 'launch_free',
            capabilities: capabilitiesFor('launch_free'),
            userId: null,
            expiresAt: null,
            offline: false,
            errorCode: null,
          }}
          open
          busy={false}
          message={null}
          confirmationEmail={null}
          onClose={vi.fn()}
          onSignIn={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          onResendConfirmation={vi.fn()}
          onCancelConfirmation={vi.fn()}
          onSignOut={vi.fn()}
        />,
      )
    })

    expect(container.textContent).toContain('Entrar para sincronizar na nuvem')
    expect(container.textContent).toContain('licença MIT')
    expect(container.textContent).toContain('@servidor_ia_br')
    expect(container.textContent).not.toContain('R$ 19,90')
    expect(container.textContent).not.toContain('R$ 159,90')
    expect(container.textContent).not.toContain('Mercado Pago')
    expect(container.textContent).not.toContain('Planos e assinatura')
  })

  it('allows signing out when connected without showing subscription controls', async () => {
    const onSignOut = vi.fn().mockResolvedValue(undefined)
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    act(() => {
      root?.render(
        <CommercialAccess
          access={{
            state: 'launch_free',
            capabilities: capabilitiesFor('launch_free'),
            userId: 'user-123',
            expiresAt: null,
            offline: false,
            errorCode: null,
          }}
          open
          busy={false}
          message={null}
          confirmationEmail={null}
          onClose={vi.fn()}
          onSignIn={vi.fn()}
          onSignUp={vi.fn()}
          onVerifyEmail={vi.fn()}
          onResendConfirmation={vi.fn()}
          onCancelConfirmation={vi.fn()}
          onSignOut={onSignOut}
        />,
      )
    })

    const signOutBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sair da conta'),
    )
    expect(signOutBtn).toBeTruthy()
    await act(async () => {
      signOutBtn?.click()
    })
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
