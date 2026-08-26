// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  submit: null as null | ((data: { token: string }) => Promise<void>),
  ready: null as null | (() => void),
  error: null as null | ((error: { message: string }) => void),
  initialization: null as null | { amount: number; payer?: { email: string } },
}))

vi.mock('../lib/mercadoPagoSdk', () => ({
  initMercadoPago: sdk.init,
  CardPayment: (props: {
    onSubmit: (data: { token: string }) => Promise<void>
    onReady: () => void
    onError: (error: { message: string }) => void
    initialization: { amount: number; payer?: { email: string } }
  }) => {
    sdk.submit = props.onSubmit
    sdk.ready = props.onReady
    sdk.error = props.onError
    sdk.initialization = props.initialization
    return <div data-testid="mercado-pago-card" />
  },
}))

import { MonthlyCardCheckout } from './MonthlyCardCheckout'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
  sdk.init.mockClear()
  sdk.submit = null
  sdk.ready = null
  sdk.error = null
  sdk.initialization = null
})

function renderCheckout(
  onAuthorize = vi.fn().mockResolvedValue(undefined),
  payerEmail: string | null = null,
) {
  container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  act(() => {
    root.render(
      <MonthlyCardCheckout
        authorizing={false}
        environment="test"
        onAuthorize={onAuthorize}
        onCancel={vi.fn()}
        payerEmail={payerEmail}
        publicKey="TEST-public-key-1234567890"
      />,
    )
  })
  return onAuthorize
}

describe('MonthlyCardCheckout', () => {
  it('initializes the official SDK and forwards only the ephemeral token', async () => {
    const onAuthorize = renderCheckout()

    expect(sdk.init).toHaveBeenCalledWith('TEST-public-key-1234567890', {
      locale: 'pt-BR',
    })
    await act(async () => {
      await sdk.submit?.({ token: 'card-token-1234567890abcdef' })
    })
    expect(onAuthorize).toHaveBeenCalledWith('card-token-1234567890abcdef')
  })

  it('shows a safe error without exposing provider details', () => {
    renderCheckout()
    act(() => sdk.error?.({ message: 'provider internals and card details' }))

    expect(container?.textContent).toContain('Não foi possível carregar os campos seguros do cartão')
    expect(container?.textContent).not.toContain('provider internals')
  })

  it('removes the loading placeholder when the secure fields are ready', () => {
    renderCheckout()
    expect(container?.textContent).toContain('Carregando campos seguros')
    act(() => sdk.ready?.())
    expect(container?.textContent).not.toContain('Carregando campos seguros')
  })

  it('prefills the test payer and shows only fictitious approval data', () => {
    renderCheckout(undefined, 'buyer@testuser.com')

    expect(sdk.initialization).toEqual({
      amount: 19.9,
      payer: { email: 'buyer@testuser.com' },
    })
    expect(container?.textContent).toContain('APRO')
    expect(container?.textContent).toContain('12345678909')
  })

  it('replaces an endless SDK loading state with a safe recovery message', () => {
    vi.useFakeTimers()
    try {
      renderCheckout()
      act(() => vi.advanceTimersByTime(15_000))

      expect(container?.textContent).not.toContain('Carregando campos seguros')
      expect(container?.textContent).toContain('Os campos seguros demoraram mais que o esperado')
    } finally {
      vi.useRealTimers()
    }
  })
})
