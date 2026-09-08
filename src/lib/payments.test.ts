import { describe, expect, it, vi } from 'vitest'

import {
  checkoutCanReconcile,
  PaymentService,
  PaymentServiceError,
  type PaymentClient,
} from './payments'

function client(
  result: { data: unknown; error: { message: string; code?: string; context?: unknown } | null },
): PaymentClient & { invoke: ReturnType<typeof vi.fn> } {
  const invoke = vi.fn().mockResolvedValue(result)
  return { functions: { invoke }, invoke } as unknown as PaymentClient & {
    invoke: ReturnType<typeof vi.fn>
  }
}

describe('PaymentService', () => {
  it('does not reconcile an order while the monthly card flow is active', () => {
    expect(checkoutCanReconcile('collecting_card')).toBe(false)
    expect(checkoutCanReconcile('authorizing')).toBe(false)
    expect(checkoutCanReconcile('payment_pending')).toBe(true)
    expect(checkoutCanReconcile('idle')).toBe(true)
  })

  it('creates an idempotent hosted Checkout Pro redirect', async () => {
    const mock = client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000001',
        checkout_id: 'pref-1',
        checkout_type: 'preference',
        checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect',
        status: 'checkout_created',
      },
      error: null,
    })
    const service = new PaymentService(mock)

    await expect(
      service.createCheckout('annual', '10000000-0000-4000-8000-000000000001'),
    ).resolves.toEqual({
      orderId: '10000000-0000-4000-8000-000000000001',
      checkoutId: 'pref-1',
      checkoutType: 'preference',
      checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect',
      status: 'checkout_created',
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('create-checkout', {
      body: { requestId: '10000000-0000-4000-8000-000000000001', plan: 'annual' },
    })
  })

  it('prepares an authenticated monthly card checkout intent', async () => {
    const mock = client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000002',
        checkout_type: 'card',
        public_key: 'TEST-public-key-1234567890',
        environment: 'test',
        payer_email: 'buyer@testuser.com',
        status: 'card_required',
      },
      error: null,
    })
    const service = new PaymentService(mock)

    await expect(service.prepareMonthly(
      '10000000-0000-4000-8000-000000000002',
    )).resolves.toEqual({
      orderId: '10000000-0000-4000-8000-000000000002',
      publicKey: 'TEST-public-key-1234567890',
      environment: 'test',
      payerEmail: 'buyer@testuser.com',
      status: 'card_required',
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('create-checkout', {
      body: {
        requestId: '10000000-0000-4000-8000-000000000002',
        plan: 'monthly',
      },
    })
  })

  it('authorizes the monthly subscription with an ephemeral card token', async () => {
    const mock = client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000002',
        checkout_id: 'preapproval-1',
        checkout_type: 'subscription',
        status: 'payment_pending',
      },
      error: null,
    })
    const service = new PaymentService(mock)

    await expect(service.authorizeMonthly(
      '10000000-0000-4000-8000-000000000002',
      'card-token-1234567890abcdef',
    )).resolves.toEqual({
      orderId: '10000000-0000-4000-8000-000000000002',
      subscriptionId: 'preapproval-1',
      status: 'payment_pending',
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('create-checkout', {
      body: {
        requestId: '10000000-0000-4000-8000-000000000002',
        plan: 'monthly',
        cardTokenId: 'card-token-1234567890abcdef',
      },
    })
  })

  it('prepares the annual web checkout with a public key', async () => {
    const mock = client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000004',
        checkout_type: 'payment',
        public_key: 'TEST-public-key-1234567890',
        environment: 'test',
        payer_email: 'buyer@testuser.com',
        status: 'card_required',
      },
      error: null,
    })

    await expect(new PaymentService(mock).prepareAnnual()).resolves.toEqual({
      orderId: '10000000-0000-4000-8000-000000000004',
      publicKey: 'TEST-public-key-1234567890',
      environment: 'test',
      payerEmail: 'buyer@testuser.com',
      status: 'card_required',
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('prepare-web-checkout', {
      body: {
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/u),
        plan: 'annual',
      },
    })
  })

  it('submits the annual web payment using only sanitized Brick data', async () => {
    const mock = client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000004',
        status: 'approved',
      },
      error: null,
    })

    await expect(new PaymentService(mock).payAnnual(
      '10000000-0000-4000-8000-000000000004',
      {
        token: 'card-token-1234567890abcdef',
        paymentMethodId: 'master',
        issuerId: '123',
        installments: 12,
        identificationType: 'CPF',
        identificationNumber: '12345678909',
      },
    )).resolves.toEqual({
      orderId: '10000000-0000-4000-8000-000000000004',
      status: 'approved',
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('process-payment', {
      body: {
        requestId: '10000000-0000-4000-8000-000000000004',
        plan: 'annual',
        token: 'card-token-1234567890abcdef',
        paymentMethodId: 'master',
        issuerId: '123',
        installments: 12,
        identificationType: 'CPF',
        identificationNumber: '12345678909',
      },
    })
  })

  it('normalizes an Orders API pending status returned by the payment endpoint', async () => {
    const service = new PaymentService(client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000004',
        status: 'in_process',
      },
      error: null,
    }))

    await expect(service.payAnnual(
      '10000000-0000-4000-8000-000000000004',
      {
        token: 'card-token-1234567890abcdef',
        paymentMethodId: 'master',
        issuerId: null,
        installments: 1,
        identificationType: 'CPF',
        identificationNumber: '12345678909',
      },
    )).resolves.toMatchObject({ status: 'pending' })
  })

  it('normalizes the Orders API processing status returned by the payment endpoint', async () => {
    const service = new PaymentService(client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000004',
        status: 'processing',
      },
      error: null,
    }))

    await expect(service.payAnnual(
      '10000000-0000-4000-8000-000000000004',
      {
        token: 'card-token-1234567890abcdef',
        paymentMethodId: 'master',
        issuerId: null,
        installments: 1,
        identificationType: 'CPF',
        identificationNumber: '12345678909',
      },
    )).resolves.toMatchObject({ status: 'pending' })
  })

  it('explains a rejected annual payment without exposing provider details', async () => {
    const service = new PaymentService(client({
      data: null,
      error: {
        code: 'mercado_pago_payment_rejected',
        message: 'private provider details',
      },
    }))

    await expect(service.payAnnual(
      '10000000-0000-4000-8000-000000000004',
      {
        token: 'card-token-1234567890abcdef',
        paymentMethodId: 'master',
        issuerId: null,
        installments: 1,
        identificationType: 'CPF',
        identificationNumber: '12345678909',
      },
    )).rejects.toMatchObject({
      code: 'mercado_pago_payment_rejected',
      message: 'O Mercado Pago não aprovou este pagamento. Nenhum acesso foi alterado.',
    })
  })

  it('keeps compatibility with the current preference response during rollout', async () => {
    const service = new PaymentService(client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000003',
        preference_id: 'legacy-pref-1',
        checkout_url: 'https://www.mercadopago.com.br/checkout/v1/redirect',
        status: 'preference_created',
      },
      error: null,
    }))

    await expect(service.createCheckout('annual')).resolves.toMatchObject({
      checkoutId: 'legacy-pref-1',
      checkoutType: 'preference',
      status: 'checkout_created',
    })
  })

  it('rejects a checkout redirect outside Mercado Pago', async () => {
    const service = new PaymentService(client({
      data: {
        order_id: '10000000-0000-4000-8000-000000000001',
        checkout_id: 'pref-1',
        checkout_type: 'preference',
        checkout_url: 'https://attacker.example/checkout',
        status: 'checkout_created',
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
        checkout_id: 'pref-1',
        checkout_type: 'preference',
        checkout_url: 'not-a-url',
        status: 'checkout_created',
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
      message: 'Os pagamentos estão indisponíveis temporariamente. Tente novamente em alguns instantes.',
    })
  })

  it('reads a structured Edge Function error from the response context', async () => {
    const context = new Response(JSON.stringify({
      error: {
        code: 'mercado_pago_test_credentials_required',
        message: 'provider detail must remain server-side',
      },
    }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })
    const mock = client({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context,
      },
    })

    await expect(new PaymentService(mock).prepareAnnual()).rejects.toMatchObject({
      code: 'mercado_pago_test_credentials_required',
      message: 'O Mercado Pago está usando uma credencial de produção no ambiente de teste. Configure as credenciais de teste.',
    })
  })

  it('explains that an active monthly subscription cannot be duplicated', async () => {
    const service = new PaymentService(client({
      data: null,
      error: {
        code: 'active_subscription_exists',
        message: 'request conflict',
      },
    }))

    await expect(service.prepareMonthly()).rejects.toMatchObject({
      code: 'active_subscription_exists',
      message: 'Sua assinatura mensal já está ativa nesta conta.',
    })
  })

  it('does not expose unknown provider errors to the checkout', async () => {
    const service = new PaymentService(client({
      data: null,
      error: {
        code: 'provider_internal_error',
        message: 'private provider details',
      },
    }))

    await expect(service.prepareAnnual()).rejects.toMatchObject({
      code: 'provider_internal_error',
      message: 'Não foi possível preparar o checkout. Tente novamente em alguns instantes.',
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
