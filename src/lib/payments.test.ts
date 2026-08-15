import { describe, expect, it, vi } from 'vitest'

import {
  PaymentService,
  PaymentServiceError,
  type PaymentClient,
} from './payments'

function client(
  result: { data: unknown; error: { message: string; code?: string } | null },
): PaymentClient & { invoke: ReturnType<typeof vi.fn> } {
  const invoke = vi.fn().mockResolvedValue(result)
  return { functions: { invoke }, invoke } as unknown as PaymentClient & {
    invoke: ReturnType<typeof vi.fn>
  }
}

describe('PaymentService', () => {
  it('creates an idempotent hosted Checkout Pro redirect', async () => {
    const mock = client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000001',
        preference_id: 'pref-1',
        checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect',
        status: 'preference_created',
      },
      error: null,
    })
    const service = new PaymentService(mock)

    await expect(
      service.createCheckout('monthly', '10000000-0000-4000-8000-000000000001'),
    ).resolves.toEqual({
      orderId: '10000000-0000-4000-8000-000000000001',
      preferenceId: 'pref-1',
      checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect',
      status: 'preference_created',
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('create-checkout', {
      body: { requestId: '10000000-0000-4000-8000-000000000001', plan: 'monthly' },
    })
  })

  it('rejects a checkout redirect outside Mercado Pago', async () => {
    const service = new PaymentService(client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000001',
        preference_id: 'pref-1',
        checkout_url: 'https://attacker.example/checkout',
        status: 'preference_created',
      },
      error: null,
    }))
    await expect(service.createCheckout('annual')).rejects.toMatchObject({
      code: 'invalid_checkout_url',
    } satisfies Partial<PaymentServiceError>)
  })

  it('rejects a malformed checkout redirect', async () => {
    const service = new PaymentService(client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000001',
        preference_id: 'pref-1',
        checkout_url: 'not-a-url',
        status: 'preference_created',
      },
      error: null,
    }))
    await expect(service.createCheckout('monthly')).rejects.toMatchObject({
      code: 'invalid_checkout_url',
    } satisfies Partial<PaymentServiceError>)
  })

  it('reads only the server-confirmed order status', async () => {
    const service = new PaymentService(client({
      data: {
        order: {
          id: '10000000-0000-4000-8000-000000000001',
          status: 'approved',
          product_code: 'resumoselect_pro_30d',
          expected_amount_cents: 1990,
          currency: 'BRL',
          approved_at: '2026-07-30T12:00:00Z',
          access_until: '2026-08-29T12:00:00Z',
          updated_at: '2026-07-30T12:00:01Z',
        },
      },
      error: null,
    }))
    await expect(
      service.status('10000000-0000-4000-8000-000000000001'),
    ).resolves.toMatchObject({
      status: 'approved',
      amountCents: 1990,
      currency: 'BRL',
    })
  })

  it('preserves structured disabled errors from the server', async () => {
    const service = new PaymentService(client({
      data: null,
      error: {
        code: 'payments_disabled',
        message: 'Pagamentos indisponíveis.',
      },
    }))
    await expect(service.createCheckout('monthly')).rejects.toMatchObject({
      code: 'payments_disabled',
      message: 'As assinaturas ainda estão em homologação. O teste grátis continua disponível.',
    })
  })

  it('rejects an unknown payment status', async () => {
    const service = new PaymentService(client({
      data: {
        order: {
          id: '10000000-0000-4000-8000-000000000001',
          status: 'made_up',
          product_code: 'resumoselect_pro_30d',
          expected_amount_cents: 1990,
          currency: 'BRL',
          updated_at: '2026-08-04T12:00:00Z',
        },
      },
      error: null,
    }))
    await expect(
      service.status('10000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ code: 'invalid_server_response' })
  })
})
