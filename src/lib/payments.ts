import { v7 as uuid } from 'uuid'

import { getSupabaseClient } from './supabase'

type ServiceError = {
  message: string
  code?: string
  context?: unknown
}

export type PaymentClient = {
  functions: {
    invoke: (
      name: 'create-checkout' | 'checkout-status' | 'prepare-web-checkout' | 'process-payment',
      options: {
        body: {
          requestId: string
          plan?: PaymentPlan
          cardTokenId?: string
          token?: string
          paymentMethodId?: string
          issuerId?: string | null
          installments?: number
          identificationType?: 'CPF' | 'CNPJ'
          identificationNumber?: string
        }
      },
    ) => Promise<{ data: unknown; error: ServiceError | null }>
  }
}

export type PaymentPlan = 'monthly' | 'annual'

export type CheckoutPhase =
  | 'idle'
  | 'preparing'
  | 'collecting_card'
  | 'authorizing'
  | 'verifying'
  | 'payment_pending'
  | 'approved'
  | 'rejected'
  | 'error'

export type CheckoutUiState = {
  plan: PaymentPlan | null
  phase: CheckoutPhase
  message: string | null
}

export function checkoutCanReconcile(phase: CheckoutPhase): boolean {
  return phase !== 'collecting_card' && phase !== 'authorizing'
}

export type CheckoutType = 'preference' | 'subscription'

export type CheckoutCreated = {
  orderId: string
  checkoutId: string
  checkoutType: CheckoutType
  checkoutUrl: string
  status: 'checkout_created'
}

export type MonthlyCheckoutIntent = {
  orderId: string
  publicKey: string
  environment: 'test' | 'production'
  payerEmail: string | null
  status: 'card_required'
}

export type MonthlyAuthorization = {
  orderId: string
  subscriptionId: string
  status: 'payment_pending'
}

export type AnnualCheckoutIntent = {
  orderId: string
  publicKey: string
  environment: 'test' | 'production'
  payerEmail: string
  status: 'card_required'
}

export type AnnualPaymentInput = {
  token: string
  paymentMethodId: string
  issuerId: string | null
  installments: number
  identificationType: 'CPF' | 'CNPJ'
  identificationNumber: string
}

export type AnnualPaymentResult = {
  orderId: string
  status: CheckoutStatus
}

type CheckoutResponse = Record<string, unknown> & {
  order_id?: unknown
  checkout_id?: unknown
  checkout_type?: unknown
  preference_id?: unknown
  status?: unknown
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

function normalizedCheckoutStatus(value: string): string {
  switch (value.toLowerCase()) {
    case 'processed':
      return 'approved'
    case 'action_required':
    case 'at_terminal':
    case 'created':
    case 'in_process':
    case 'processing':
      return 'pending'
    default:
      return value.toLowerCase()
  }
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

async function serviceError(error: ServiceError, fallback: string): Promise<PaymentServiceError> {
  let structuredCode: string | undefined
  let structuredMessage: string | undefined
  if (error.context instanceof Response) {
    try {
      const payload = await error.context.clone().json() as unknown
      const nested = payload && typeof payload === 'object' && 'error' in payload
        ? (payload as { error?: unknown }).error
        : null
      if (nested && typeof nested === 'object') {
        const body = nested as { code?: unknown; message?: unknown }
        structuredCode = typeof body.code === 'string' ? body.code : undefined
        structuredMessage = typeof body.message === 'string' ? body.message : undefined
      }
    } catch {
      // Supabase may have already consumed the response body. Keep the
      // generic fallback in that case.
    }
  }
  const code = structuredCode ?? error.code ?? fallback
  const friendlyMessages: Record<string, string> = {
    payments_disabled: 'Os pagamentos estão indisponíveis temporariamente. Tente novamente em alguns instantes.',
    checkout_creation_failed: 'Não foi possível preparar o checkout. Tente novamente em alguns instantes.',
    checkout_status_failed: 'Não foi possível consultar o pagamento. Tente novamente em alguns instantes.',
    checkout_order_not_found: 'Não encontramos essa tentativa de pagamento. Inicie uma nova compra.',
    invalid_user_token: 'Sua sessão expirou. Entre novamente para continuar.',
    invalid_card_token: 'Preencha novamente os dados seguros do cartão.',
    active_subscription_exists: 'Sua assinatura mensal já está ativa nesta conta.',
    invalid_payment_payer: 'Confira os dados de identificação do pagador.',
    mercado_pago_payment_rejected: 'O Mercado Pago não aprovou este pagamento. Nenhum acesso foi alterado.',
    mercado_pago_test_credentials_required: 'O Mercado Pago está usando uma credencial de produção no ambiente de teste. Configure as credenciais de teste.',
    subscription_resume_failed: 'Não foi possível reativar a renovação agora.',
  }
  const rawMessage = structuredMessage ?? error.message
  const networkMessage = /failed to fetch|network|timeout/iu.test(rawMessage)
    ? 'Não foi possível conectar ao serviço. Verifique sua internet e tente novamente.'
    : null
  return new PaymentServiceError(
    code,
    friendlyMessages[code]
      ?? networkMessage
      ?? friendlyMessages[fallback]
      ?? 'Não foi possível concluir o pagamento.',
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
    if (error) throw await serviceError(error, 'checkout_creation_failed')
    const response = object(data) as CheckoutResponse
    const checkoutId = typeof response.checkout_id === 'string'
      ? response.checkout_id
      : response.preference_id
    const checkoutType = response.checkout_type === 'subscription'
      ? 'subscription'
      : response.checkout_type === 'preference'
        ? 'preference'
        : typeof response.preference_id === 'string'
          ? 'preference'
          : null
    const status = response.status === 'checkout_created'
      ? 'checkout_created'
      : response.status === 'preference_created'
        ? 'checkout_created'
        : null
    if (
      typeof response.order_id !== 'string'
      || typeof checkoutId !== 'string'
      || !checkoutType
      || !status
    ) {
      throw new PaymentServiceError('invalid_server_response', 'Resposta de pagamento inválida.')
    }
    return {
      orderId: response.order_id,
      checkoutId,
      checkoutType,
      checkoutUrl: providerCheckoutUrl(response.checkout_url),
      status,
    }
  }

  async prepareMonthly(requestId = uuid()): Promise<MonthlyCheckoutIntent> {
    const { data, error } = await this.client.functions.invoke(
      'create-checkout',
      { body: { requestId, plan: 'monthly' } },
    )
    if (error) throw await serviceError(error, 'checkout_creation_failed')
    const response = object(data)
    const publicKey = response.public_key
    const payerEmail = typeof response.payer_email === 'string' && response.payer_email.includes('@')
      ? response.payer_email
      : null
    if (
      typeof response.order_id !== 'string'
      || response.checkout_type !== 'card'
      || typeof publicKey !== 'string'
      || !/^[A-Za-z0-9_-]{16,200}$/.test(publicKey)
      || (response.environment !== 'test' && response.environment !== 'production')
      || (response.environment === 'test' && !payerEmail)
      || response.status !== 'card_required'
    ) {
      throw new PaymentServiceError('invalid_server_response', 'Configuração de pagamento inválida.')
    }
    return {
      orderId: response.order_id,
      publicKey,
      environment: response.environment,
      payerEmail,
      status: 'card_required',
    }
  }

  async authorizeMonthly(
    requestId: string,
    cardTokenId: string,
  ): Promise<MonthlyAuthorization> {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(cardTokenId)) {
      throw new PaymentServiceError('invalid_card_token', 'Preencha novamente os dados seguros do cartão.')
    }
    const { data, error } = await this.client.functions.invoke(
      'create-checkout',
      { body: { requestId, plan: 'monthly', cardTokenId } },
    )
    if (error) throw await serviceError(error, 'checkout_creation_failed')
    const response = object(data)
    if (
      typeof response.order_id !== 'string'
      || typeof response.checkout_id !== 'string'
      || response.checkout_type !== 'subscription'
      || response.status !== 'payment_pending'
    ) {
      throw new PaymentServiceError('invalid_server_response', 'Resposta da assinatura inválida.')
    }
    return {
      orderId: response.order_id,
      subscriptionId: response.checkout_id,
      status: 'payment_pending',
    }
  }

  async prepareAnnual(requestId = uuid()): Promise<AnnualCheckoutIntent> {
    const { data, error } = await this.client.functions.invoke(
      'prepare-web-checkout',
      { body: { requestId, plan: 'annual' } },
    )
    if (error) throw await serviceError(error, 'checkout_creation_failed')
    const response = object(data)
    if (
      typeof response.order_id !== 'string'
      || response.checkout_type !== 'payment'
      || typeof response.public_key !== 'string'
      || !/^[A-Za-z0-9_-]{16,200}$/.test(response.public_key)
      || (response.environment !== 'test' && response.environment !== 'production')
      || typeof response.payer_email !== 'string'
      || !response.payer_email.includes('@')
      || response.status !== 'card_required'
    ) {
      throw new PaymentServiceError('invalid_server_response', 'Configuração de pagamento inválida.')
    }
    return {
      orderId: response.order_id,
      publicKey: response.public_key,
      environment: response.environment,
      payerEmail: response.payer_email,
      status: 'card_required',
    }
  }

  async payAnnual(
    requestId: string,
    input: AnnualPaymentInput,
  ): Promise<AnnualPaymentResult> {
    if (
      !/^[A-Za-z0-9_-]{16,128}$/.test(input.token)
      || !/^[A-Za-z0-9_-]{2,50}$/.test(input.paymentMethodId)
      || (input.issuerId !== null && !/^[A-Za-z0-9_-]{1,50}$/.test(input.issuerId))
      || !Number.isInteger(input.installments)
      || input.installments < 1
      || input.installments > 12
      || (input.identificationType === 'CPF' && !/^\d{11}$/.test(input.identificationNumber))
      || (input.identificationType === 'CNPJ' && !/^\d{14}$/.test(input.identificationNumber))
    ) {
      throw new PaymentServiceError('invalid_payment_payer', 'Confira os dados de identificação do pagador.')
    }
    const { data, error } = await this.client.functions.invoke(
      'process-payment',
      {
        body: {
          requestId,
          plan: 'annual',
          token: input.token,
          paymentMethodId: input.paymentMethodId,
          issuerId: input.issuerId,
          installments: input.installments,
          identificationType: input.identificationType,
          identificationNumber: input.identificationNumber,
        },
      },
    )
    if (error) throw await serviceError(error, 'checkout_creation_failed')
    const response = object(data)
    const status = typeof response.status === 'string'
      ? normalizedCheckoutStatus(response.status)
      : ''
    if (typeof response.order_id !== 'string' || !CHECKOUT_STATUSES.has(status as CheckoutStatus)) {
      throw new PaymentServiceError('invalid_server_response', 'Resposta de pagamento inválida.')
    }
    return { orderId: response.order_id, status: status as CheckoutStatus }
  }

  async status(orderId: string): Promise<CheckoutSnapshot> {
    const { data, error } = await this.client.functions.invoke(
      'checkout-status',
      { body: { requestId: orderId } },
    )
    if (error) throw await serviceError(error, 'checkout_status_failed')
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
