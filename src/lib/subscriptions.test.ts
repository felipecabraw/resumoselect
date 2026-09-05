import { describe, expect, it, vi } from 'vitest'

import {
  SubscriptionService,
  SubscriptionServiceError,
  subscriptionSupersedesPendingCheckout,
  type SubscriptionClient,
} from './subscriptions'

function client(
  result: { data: unknown; error: { message: string; code?: string } | null },
): SubscriptionClient & { invoke: ReturnType<typeof vi.fn> } {
  const invoke = vi.fn().mockResolvedValue(result)
  return { functions: { invoke }, invoke } as unknown as SubscriptionClient & {
    invoke: ReturnType<typeof vi.fn>
  }
}

describe('SubscriptionService', () => {
  it('lets a confirmed paid subscription override stale pending checkout state', () => {
    const summary = {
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
    } as const

    expect(subscriptionSupersedesPendingCheckout(summary)).toBe(true)
    expect(subscriptionSupersedesPendingCheckout({
      ...summary,
      lifecycle: 'cancellation_scheduled',
      nextPaymentAt: null,
      canCancel: false,
      canResume: true,
    })).toBe(true)
    expect(subscriptionSupersedesPendingCheckout({
      ...summary,
      lifecycle: 'awaiting_first_charge',
    })).toBe(false)
  })

  it('reads the canonical active monthly subscription summary', async () => {
    const mock = client({
      data: {
        subscription: {
          lifecycle: 'active',
          plan_code: 'resumoselect_pro_30d',
          amount_cents: 1990,
          currency: 'BRL',
          last_payment_at: '2026-08-25T13:01:48.000Z',
          next_payment_at: '2026-09-25T13:01:48.000Z',
          access_until: '2026-10-01T12:00:37.000Z',
          cancelled_at: null,
          can_cancel: true,
          can_resume: false,
        },
      },
      error: null,
    })

    await expect(new SubscriptionService(mock).status()).resolves.toEqual({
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
    })
    expect(mock.functions.invoke).toHaveBeenCalledOnce()
    expect(mock.functions.invoke).toHaveBeenCalledWith('subscription-status', {
      body: { requestId: expect.stringMatching(/^[0-9a-f-]{36}$/u) },
    })
  })

  it('keeps the paid-through date after renewal cancellation', async () => {
    const service = new SubscriptionService(client({
      data: {
        subscription: {
          lifecycle: 'cancellation_scheduled',
          plan_code: 'resumoselect_pro_30d',
          amount_cents: 1990,
          currency: 'BRL',
          last_payment_at: '2026-08-25T13:01:48.000Z',
          next_payment_at: null,
          access_until: '2026-10-01T12:00:37.000Z',
          cancelled_at: '2026-08-26T10:00:00.000Z',
          can_cancel: false,
          can_resume: true,
        },
      },
      error: null,
    }))

    await expect(service.cancel()).resolves.toMatchObject({
      lifecycle: 'cancellation_scheduled',
      nextPaymentAt: null,
      accessUntil: '2026-10-01T12:00:37.000Z',
      canCancel: false,
      canResume: true,
    })
  })

  it('reactivates monthly renewal and restores the next billing date', async () => {
    const mock = client({
      data: {
        subscription: {
          lifecycle: 'active',
          plan_code: 'resumoselect_pro_30d',
          amount_cents: 1990,
          currency: 'BRL',
          last_payment_at: '2026-08-25T13:01:48.000Z',
          next_payment_at: '2026-09-25T13:01:48.000Z',
          access_until: '2026-10-31T12:00:37.000Z',
          cancelled_at: null,
          can_cancel: true,
          can_resume: false,
        },
      },
      error: null,
    })

    await expect(new SubscriptionService(mock).resume()).resolves.toMatchObject({
      lifecycle: 'active',
      nextPaymentAt: '2026-09-25T13:01:48.000Z',
      canCancel: true,
      canResume: false,
    })
    expect(mock.functions.invoke).toHaveBeenCalledWith('resume-subscription', {
      body: { requestId: expect.stringMatching(/^[0-9a-f-]{36}$/u) },
    })
  })

  it('returns null when the account has no recurring subscription', async () => {
    const service = new SubscriptionService(client({
      data: { subscription: null },
      error: null,
    }))

    await expect(service.status()).resolves.toBeNull()
  })

  it('reads the confirmed annual one-time payment alongside recurring status', async () => {
    const service = new SubscriptionService(client({
      data: {
        subscription: null,
        one_time_payment: {
          order_id: '52000000-0000-4000-8000-000000000001',
          plan_code: 'resumoselect_pro_365d',
          amount_cents: 15990,
          currency: 'BRL',
          paid_at: '2026-08-26T15:00:00.000Z',
          access_until: '2027-08-26T15:00:00.000Z',
        },
      },
      error: null,
    }))

    await expect(service.billingStatus()).resolves.toEqual({
      subscription: null,
      oneTimePayment: {
        orderId: '52000000-0000-4000-8000-000000000001',
        planCode: 'resumoselect_pro_365d',
        amountCents: 15990,
        currency: 'BRL',
        paidAt: '2026-08-26T15:00:00.000Z',
        accessUntil: '2027-08-26T15:00:00.000Z',
      },
    })
  })

  it('rejects malformed billing dates instead of displaying invented information', async () => {
    const service = new SubscriptionService(client({
      data: {
        subscription: {
          lifecycle: 'active',
          plan_code: 'resumoselect_pro_30d',
          amount_cents: 1990,
          currency: 'BRL',
          last_payment_at: 'not-a-date',
          next_payment_at: null,
          access_until: '2026-10-01T12:00:37.000Z',
          cancelled_at: null,
          can_cancel: true,
          can_resume: false,
        },
      },
      error: null,
    }))

    await expect(service.status()).rejects.toMatchObject({
      code: 'invalid_server_response',
    } satisfies Partial<SubscriptionServiceError>)
  })

  it('maps cancellation failures to a safe customer message', async () => {
    const service = new SubscriptionService(client({
      data: null,
      error: {
        code: 'subscription_not_cancellable',
        message: 'provider rejected request',
      },
    }))

    await expect(service.cancel()).rejects.toMatchObject({
      code: 'subscription_not_cancellable',
      message: 'Esta assinatura não pode mais ser cancelada.',
    } satisfies Partial<SubscriptionServiceError>)
  })

  it('does not expose unknown provider errors to the account page', async () => {
    const service = new SubscriptionService(client({
      data: null,
      error: {
        code: 'provider_internal_error',
        message: 'private provider details',
      },
    }))

    await expect(service.cancel()).rejects.toMatchObject({
      code: 'provider_internal_error',
      message: 'Não foi possível cancelar a renovação agora.',
    } satisfies Partial<SubscriptionServiceError>)
  })
})
