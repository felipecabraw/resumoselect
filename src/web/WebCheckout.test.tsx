// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  paymentProps: null as null | { onSubmit: (payload: unknown) => Promise<void> },
}))

const monthly = vi.hoisted(() => ({
  props: null as null | { authorizing: boolean; onAuthorize: (token: string) => Promise<void> },
}))

vi.mock('../lib/mercadoPagoSdk', () => ({
  initMercadoPago: sdk.init,
  Payment: (props: { onSubmit: (payload: unknown) => Promise<void> }) => {
    sdk.paymentProps = props
    return <div data-testid="payment-brick" />
  },
}))

vi.mock('../components/MonthlyCardCheckout', () => ({
  MonthlyCardCheckout: (props: {
    authorizing: boolean
    onAuthorize: (token: string) => Promise<void>
  }) => {
    monthly.props = props
    return <button data-testid="monthly-submit" onClick={() => { void props.onAuthorize('card-token-1234567890abcdef') }} type="button">Enviar</button>
  },
}))

import { WebCheckout } from './WebCheckout'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement | null = null
let unmount: (() => void) | null = null

afterEach(() => {
  if (unmount) act(unmount)
  container?.remove()
  container = null
  unmount = null
  sdk.init.mockClear()
  sdk.paymentProps = null
  monthly.props = null
})

function renderCheckout(paymentService: {
  prepareMonthly: () => Promise<unknown>
  prepareAnnual: () => Promise<unknown>
  authorizeMonthly: () => Promise<unknown>
  payAnnual: () => Promise<unknown>
}, plan: 'monthly' | 'annual' = 'monthly', orderId?: string) {
  container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  unmount = () => root.unmount()
  act(() => {
    root.render(
      <WebCheckout
        email="buyer@example.com"
        onBack={vi.fn()}
        onComplete={vi.fn().mockResolvedValue(undefined)}
        orderId={orderId}
        paymentService={paymentService as never}
        plan={plan}
      />,
    )
  })
}

describe('WebCheckout', () => {
  it('keeps the monthly card form mounted while authorization is pending', async () => {
    let resolveAuthorization: (() => void) | undefined
    const authorization = new Promise<{ orderId: string }>((resolve) => {
      resolveAuthorization = () => resolve({ orderId: '10000000-0000-4000-8000-000000000001' })
    })
    const paymentService = {
      prepareMonthly: vi.fn().mockResolvedValue({
        orderId: '10000000-0000-4000-8000-000000000001',
        publicKey: 'TEST-public-key-1234567890',
        environment: 'test',
        payerEmail: 'buyer@example.com',
        status: 'card_required',
      }),
      prepareAnnual: vi.fn(),
      authorizeMonthly: vi.fn().mockReturnValue(authorization),
      payAnnual: vi.fn(),
    }

    renderCheckout(paymentService)
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(monthly.props).toMatchObject({ authorizing: false })
    expect(container?.querySelector('[data-testid="monthly-submit"]')).not.toBeNull()

    act(() => { container?.querySelector<HTMLButtonElement>('[data-testid="monthly-submit"]')?.click() })
    await act(async () => { await Promise.resolve() })
    expect(monthly.props).toMatchObject({ authorizing: true })
    expect(container?.querySelector('[data-testid="monthly-submit"]')).not.toBeNull()

    resolveAuthorization?.()
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(monthly.props).toMatchObject({ authorizing: false })
  })

  it('reuses the order created by the desktop app', async () => {
    const paymentService = {
      prepareMonthly: vi.fn().mockResolvedValue({
        orderId: '10000000-0000-4000-8000-000000000001',
        publicKey: 'TEST-public-key-1234567890',
        environment: 'test',
        payerEmail: 'buyer@example.com',
        status: 'card_required',
      }),
      prepareAnnual: vi.fn(),
      authorizeMonthly: vi.fn(),
      payAnnual: vi.fn(),
    }

    renderCheckout(paymentService, 'monthly', '10000000-0000-4000-8000-000000000001')
    await act(async () => { await Promise.resolve(); await Promise.resolve() })

    expect(paymentService.prepareMonthly).toHaveBeenCalledWith('10000000-0000-4000-8000-000000000001')
  })
})
