import { v7 as uuid } from 'uuid'

import { getSupabaseClient } from './supabase'

type ServiceError = {
  message: string
  code?: string
}

export type PaymentClient = {
  functions: {
    invoke: (
      name: 'create-checkout' | 'checkout-status',
      options: { body: { requestId: string; plan?: PaymentPlan } },
    ) => Promise<{ data: unknown; error: ServiceError | null }>
  }
}

export type PaymentPlan = 'monthly' | 'annual'

export type CheckoutCreated = {
  orderId: string
  preferenceId: string
  checkoutUrl: string
  status: 'preference_created'
}

export type CheckoutStatus =
  | 'created'
  | 'preference_created'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'refunded'
  | 'charged_back'
  | 'expired'
  | 'failed'

const CHECKOUT_STATUSES = new Set<CheckoutStatus>([
  'created',
  'preference_created',
  'pending',
  'approved',
  'rejected',
  'cancelled',
  'refunded',
  'charged_back',
  'expired',
  'failed',
])

export type CheckoutSnapshot = {
  orderId: string
  status: CheckoutStatus
  productCode: string
  amountCents: number
  currency: 'BRL'
  approvedAt: string | null
  accessUntil: string | null
  updatedAt: string
}

export class PaymentServiceError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'PaymentServiceError'
    this.code = code
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    throw new PaymentServiceError('invalid_server_response', 'Resposta de pagamento inválida.')
  }
  return value as Record<string, unknown>
}

function providerCheckoutUrl(value: unknown): string {
  if (typeof value !== 'string') {
    throw new PaymentServiceError('invalid_checkout_url', 'Link de pagamento inválido.')
  }
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new PaymentServiceError('invalid_checkout_url', 'Link de pagamento inválido.')
  }
  const host = url.hostname.toLowerCase()
  const trusted = host === 'mercadopago.com'
    || host.endsWith('.mercadopago.com')
    || host === 'mercadopago.com.br'
    || host.endsWith('.mercadopago.com.br')
  if (url.protocol !== 'https:' || !trusted) {
    throw new PaymentServiceError('invalid_checkout_url', 'Link de pagamento não confiável.')
  }
  return url.toString()
}

function serviceError(error: ServiceError, fallback: string): PaymentServiceError {
  const code = error.code ?? fallback
  const friendlyMessages: Record<string, string> = {
    payments_disabled: 'As assinaturas ainda estão em homologação. O teste grátis continua disponível.',
    checkout_creation_failed: 'Não foi possível preparar o checkout. Tente novamente em alguns instantes.',
    checkout_status_failed: 'Não foi possível consultar o pagamento. Tente novamente em alguns instantes.',
    checkout_order_not_found: 'Não encontramos essa tentativa de pagamento. Inicie uma nova compra.',
    invalid_user_token: 'Sua sessão expirou. Entre novamente para continuar.',
  }
  return new PaymentServiceError(
    code,
    friendlyMessages[code] ?? (error.message || 'Não foi possível concluir o pagamento.'),
  )
}

export class PaymentService {
  private readonly client: PaymentClient

  constructor(
    client: PaymentClient =
      getSupabaseClient() as unknown as PaymentClient,
  ) {
    this.client = client
  }

  async createCheckout(plan: PaymentPlan, requestId = uuid()): Promise<CheckoutCreated> {
    const { data, error } = await this.client.functions.invoke(
      'create-checkout',
      { body: { requestId, plan } },
    )
    if (error) throw serviceError(error, 'checkout_creation_failed')
    const response = object(data)
    if (
      typeof response.order_id !== 'string'
      || typeof response.preference_id !== 'string'
      || response.status !== 'preference_created'
    ) {
      throw new PaymentServiceError('invalid_server_response', 'Resposta de pagamento inválida.')
    }
    return {
      orderId: response.order_id,
      preferenceId: response.preference_id,
      checkoutUrl: providerCheckoutUrl(response.checkout_url),
      status: response.status,
    }
  }

  async status(orderId: string): Promise<CheckoutSnapshot> {
    const { data, error } = await this.client.functions.invoke(
      'checkout-status',
      { body: { requestId: orderId } },
    )
    if (error) throw serviceError(error, 'checkout_status_failed')
    const order = object(object(data).order)
    if (
      typeof order.id !== 'string'
      || typeof order.status !== 'string'
      || !CHECKOUT_STATUSES.has(order.status as CheckoutStatus)
      || typeof order.product_code !== 'string'
      || typeof order.expected_amount_cents !== 'number'
      || order.currency !== 'BRL'
      || typeof order.updated_at !== 'string'
    ) {
      throw new PaymentServiceError('invalid_server_response', 'Status de pagamento inválido.')
    }
    return {
      orderId: order.id,
      status: order.status as CheckoutStatus,
      productCode: order.product_code,
      amountCents: order.expected_amount_cents,
      currency: 'BRL',
      approvedAt: typeof order.approved_at === 'string' ? order.approved_at : null,
      accessUntil: typeof order.access_until === 'string' ? order.access_until : null,
      updatedAt: order.updated_at,
    }
  }
}
