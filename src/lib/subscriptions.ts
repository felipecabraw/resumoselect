import { v7 as uuid } from 'uuid'

import { getSupabaseClient } from './supabase'

type ServiceError = {
  message: string
  code?: string
}

export type SubscriptionClient = {
  functions: {
    invoke: (
      name: 'subscription-status' | 'cancel-subscription' | 'resume-subscription',
      options: { body: { requestId: string } },
    ) => Promise<{ data: unknown; error: ServiceError | null }>
  }
}

export type SubscriptionLifecycle =
  | 'awaiting_first_charge'
  | 'active'
  | 'cancellation_scheduled'
  | 'past_due'
  | 'ended'

export type SubscriptionSummary = {
  lifecycle: SubscriptionLifecycle
  planCode: 'resumoselect_pro_30d'
  amountCents: number
  currency: 'BRL'
  lastPaymentAt: string | null
  nextPaymentAt: string | null
  accessUntil: string | null
  cancelledAt: string | null
  canCancel: boolean
  canResume: boolean
}

export type OneTimePaymentSummary = {
  orderId: string
  planCode: 'resumoselect_pro_365d'
  amountCents: number
  currency: 'BRL'
  paidAt: string | null
  accessUntil: string | null
}

export type BillingStatus = {
  subscription: SubscriptionSummary | null
  oneTimePayment: OneTimePaymentSummary | null
}

export function subscriptionSupersedesPendingCheckout(
  subscription: SubscriptionSummary | null,
): boolean {
  return subscription?.lifecycle === 'active'
    || subscription?.lifecycle === 'cancellation_scheduled'
}

const LIFECYCLES = new Set<SubscriptionLifecycle>([
  'awaiting_first_charge',
  'active',
  'cancellation_scheduled',
  'past_due',
  'ended',
])

export class SubscriptionServiceError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'SubscriptionServiceError'
    this.code = code
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new SubscriptionServiceError(
      'invalid_server_response',
      'O servidor retornou dados inválidos da assinatura.',
    )
  }
  return value as Record<string, unknown>
}

function nullableIsoDate(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || !value.trim() || Number.isNaN(Date.parse(value))) {
    throw new SubscriptionServiceError(
      'invalid_server_response',
      'O servidor retornou uma data inválida da assinatura.',
    )
  }
  return value
}

function parseSubscription(value: unknown): SubscriptionSummary {
  const subscription = object(value)
  if (
    typeof subscription.lifecycle !== 'string'
    || !LIFECYCLES.has(subscription.lifecycle as SubscriptionLifecycle)
    || subscription.plan_code !== 'resumoselect_pro_30d'
    || typeof subscription.amount_cents !== 'number'
    || !Number.isSafeInteger(subscription.amount_cents)
    || subscription.amount_cents <= 0
    || subscription.currency !== 'BRL'
    || typeof subscription.can_cancel !== 'boolean'
  ) {
    throw new SubscriptionServiceError(
      'invalid_server_response',
      'O servidor retornou dados inválidos da assinatura.',
    )
  }
  return {
    lifecycle: subscription.lifecycle as SubscriptionLifecycle,
    planCode: 'resumoselect_pro_30d',
    amountCents: subscription.amount_cents,
    currency: 'BRL',
    lastPaymentAt: nullableIsoDate(subscription.last_payment_at),
    nextPaymentAt: nullableIsoDate(subscription.next_payment_at),
    accessUntil: nullableIsoDate(subscription.access_until),
    cancelledAt: nullableIsoDate(subscription.cancelled_at),
    canCancel: subscription.can_cancel,
    canResume: subscription.can_resume === true,
  }
}

function parseOneTimePayment(value: unknown): OneTimePaymentSummary | null {
  if (value === null || value === undefined) return null
  const payment = object(value)
  if (
    typeof payment.order_id !== 'string'
    || !/^[0-9a-f-]{36}$/iu.test(payment.order_id)
    || payment.plan_code !== 'resumoselect_pro_365d'
    || typeof payment.amount_cents !== 'number'
    || !Number.isSafeInteger(payment.amount_cents)
    || payment.amount_cents <= 0
    || payment.currency !== 'BRL'
  ) {
    throw new SubscriptionServiceError(
      'invalid_server_response',
      'O servidor retornou dados inválidos do plano anual.',
    )
  }
  return {
    orderId: payment.order_id,
    planCode: 'resumoselect_pro_365d',
    amountCents: payment.amount_cents,
    currency: 'BRL',
    paidAt: nullableIsoDate(payment.paid_at),
    accessUntil: nullableIsoDate(payment.access_until),
  }
}

export function parseBillingStatus(value: unknown): BillingStatus {
  const response = object(value)
  const rawSubscription = response.subscription
  return {
    subscription: rawSubscription === null || rawSubscription === undefined
      ? null
      : parseSubscription(rawSubscription),
    oneTimePayment: parseOneTimePayment(response.one_time_payment),
  }
}

function serviceError(error: ServiceError, fallbackCode: string): SubscriptionServiceError {
  const code = error.code ?? fallbackCode
  const messages: Record<string, string> = {
    subscription_not_found: 'Nenhuma assinatura mensal foi encontrada nesta conta.',
    subscription_not_cancellable: 'Esta assinatura não pode mais ser cancelada.',
    subscription_status_failed: 'Não foi possível consultar sua assinatura agora.',
    subscription_cancellation_failed: 'Não foi possível cancelar a renovação agora.',
    subscription_resume_failed: 'Não foi possível reativar a renovação agora.',
  }
  const networkMessage = /failed to fetch|network|timeout/iu.test(error.message)
    ? 'Não foi possível conectar ao serviço. Verifique sua internet e tente novamente.'
    : null
  return new SubscriptionServiceError(
    code,
    messages[code]
      ?? networkMessage
      ?? messages[fallbackCode]
      ?? 'Não foi possível atualizar a assinatura.',
  )
}

export class SubscriptionService {
  private readonly client: SubscriptionClient

  constructor(
    client: SubscriptionClient = getSupabaseClient() as unknown as SubscriptionClient,
  ) {
    this.client = client
  }

  async status(requestId = uuid()): Promise<SubscriptionSummary | null> {
    return (await this.billingStatus(requestId)).subscription
  }

  async billingStatus(requestId = uuid()): Promise<BillingStatus> {
    const { data, error } = await this.client.functions.invoke(
      'subscription-status',
      { body: { requestId } },
    )
    if (error) throw serviceError(error, 'subscription_status_failed')
    return parseBillingStatus(data)
  }

  async cancel(requestId = uuid()): Promise<SubscriptionSummary> {
    const { data, error } = await this.client.functions.invoke(
      'cancel-subscription',
      { body: { requestId } },
    )
    if (error) throw serviceError(error, 'subscription_cancellation_failed')
    return parseSubscription(object(data).subscription)
  }

  async resume(requestId = uuid()): Promise<SubscriptionSummary> {
    const { data, error } = await this.client.functions.invoke(
      'resume-subscription',
      { body: { requestId } },
    )
    if (error) throw serviceError(error, 'subscription_resume_failed')
    return parseSubscription(object(data).subscription)
  }
}
