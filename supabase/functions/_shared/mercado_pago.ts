import {
  optionalBooleanEnv,
  requiredEnv,
} from "./env.ts";

const API_BASE = "https://api.mercadopago.com";
const HEX_64 = /^[0-9a-f]{64}$/;

function providerHeaders(config: MercadoPagoConfig): HeadersInit {
  return {
    authorization: `Bearer ${config.accessToken}`,
    "content-type": "application/json",
    ...(config.environment === "test"
      ? { "x-scope": "stage" }
      : {}),
  };
}

function providerFailure(
  operation: string,
  status: number,
  body: Record<string, unknown> | null,
): Error {
  const cause = Array.isArray(body?.cause)
    ? body.cause
      .map((item) => {
        if (!item || typeof item !== "object") return "";
        const value = item as Record<string, unknown>;
        return [value.code, value.description]
          .filter((part): part is string => typeof part === "string")
          .join(" ");
      })
      .filter(Boolean)
      .join(";")
    : "";
  const detail = [body?.error, body?.message, cause]
    .filter((part): part is string => typeof part === "string")
    .join(" ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 150);
  return new Error(`${operation}:${status}${detail ? `:${detail}` : ""}`);
}

export interface MercadoPagoConfig {
  enabled: boolean;
  accessToken: string;
  publicKey: string;
  webhookSecret: string;
  environment: "test" | "production";
  monthlyPlanId: string;
  returnBaseUrl: string;
  notificationUrl: string;
  testPayerEmail: string;
}

export type BillingMode = "one_time" | "recurring";

export const COMMERCIAL_PLANS = {
  monthly: {
    productCode: "resumoselect_pro_30d",
    amountCents: 1990,
    accessDays: 30,
    billingMode: "recurring" as BillingMode,
    installments: 1,
    title: "ResumoSelect Pro - mensal",
  },
  annual: {
    productCode: "resumoselect_pro_365d",
    amountCents: 15990,
    accessDays: 365,
    billingMode: "one_time" as BillingMode,
    installments: 12,
    title: "ResumoSelect Pro - 12 meses",
  },
} as const;

export interface CheckoutOrder {
  order_id: string;
  external_reference: string;
  amount_cents: number;
  product_code: string;
  access_days: number;
  billing_mode: BillingMode;
  currency: "BRL";
  environment: "test" | "production";
  status: string;
}

export interface PreferenceResult {
  id: string;
  checkoutUrl: string;
}

export interface SubscriptionResult {
  id: string;
  status: "authorized";
}

export type MercadoPagoSubscriptionStatus =
  | "pending"
  | "authorized"
  | "paused"
  | "cancelled";

export interface MercadoPagoSubscription {
  id: string;
  status: MercadoPagoSubscriptionStatus;
  nextPaymentDate: string | null;
  transactionAmount: number;
  currencyId: "BRL";
  dateCreated: string | null;
  lastModified: string | null;
}

export interface SubscriptionPlanResult {
  id: string;
}

export interface MercadoPagoPayment {
  id: number | string;
  status: string;
  status_detail?: string | null;
  external_reference?: string | null;
  transaction_amount: number;
  currency_id: string;
  live_mode: boolean;
  date_approved?: string | null;
  date_last_updated?: string | null;
}

export interface MercadoPagoWebPaymentInput {
  token: string;
  paymentMethodId: string;
  issuerId: string | null;
  installments: number;
  identificationType: "CPF" | "CNPJ";
  identificationNumber: string;
  payerEmail: string;
}

export function normalizedPaymentStatus(value: string): string {
  switch (value.toLowerCase()) {
    case "processed":
      return "approved";
    case "action_required":
    case "at_terminal":
    case "created":
    case "in_process":
    case "processing":
      return "pending";
    default:
      return value.toLowerCase();
  }
}

export type MercadoPagoNotificationType =
  | "payment"
  | "order"
  | "subscription_preapproval"
  | "subscription_authorized_payment"
  | "subscription_preapproval_plan";

export interface PaymentNotification {
  id: string | number;
  action: string;
  type: MercadoPagoNotificationType;
  live_mode: boolean;
  date_created?: string;
  data: { id: string | number };
}

export interface MercadoPagoAuthorizedPayment {
  id: string;
  paymentId: string;
  externalReference: string | null;
}

export interface MercadoPagoAuthorizedInvoiceSummary {
  id: string;
  externalReference: string | null;
  transactionAmount: number | null;
  currencyId: string | null;
  paymentId: string | null;
  paymentStatus: string | null;
  providerUpdatedAt: string | null;
}

export function isWebhookSimulation(input: {
  notificationId: string;
  dataId: string;
  queryType: string | null;
  notificationType: MercadoPagoNotificationType;
  liveMode: boolean;
}): boolean {
  // O simulador oficial usa o ID fixo 123456 no envelope e envia o ID
  // informado pelo integrador somente em data.id.
  const isOfficialSimulatorEnvelope = input.notificationId === "123456";
  if (isOfficialSimulatorEnvelope) return true;
  return input.queryType === input.notificationType &&
    !input.liveMode && input.notificationId === input.dataId;
}

export function isUnsignedWebhookSimulation(input: {
  notificationId: string;
  dataId: string;
  notificationType: MercadoPagoNotificationType;
  queryType: string | null;
  data: Record<string, unknown> | undefined;
}): boolean {
  const transactions = input.data?.transactions;
  const payments = transactions && typeof transactions === "object"
    ? (transactions as Record<string, unknown>).payments
    : undefined;
  const isOfficialOrderResource = input.notificationType === "order" &&
    input.queryType === "order" &&
    input.data?.type === "point" &&
    (input.data.version === 3 || input.data.version === "3") &&
    typeof input.data.id === "string" &&
    Array.isArray(payments);
  return Boolean(input.dataId) &&
    (input.notificationId === "123456" || isOfficialOrderResource);
}

function isOfficialOrderSimulatorData(
  data: Record<string, unknown> | undefined,
): boolean {
  const transactions = data?.transactions;
  const payments = transactions && typeof transactions === "object"
    ? (transactions as Record<string, unknown>).payments
    : undefined;
  return data?.type === "point" &&
    data.version === 3 &&
    typeof data.id === "string" &&
    Array.isArray(payments);
}

function isRealOrderNotificationWithoutNotificationId(
  body: Record<string, unknown>,
  data: Record<string, unknown> | undefined,
): boolean {
  return typeof body.action === "string" &&
    /^order\.[a-z_]+$/u.test(body.action) &&
    body.api_version === "v1" &&
    typeof body.date_created === "string" &&
    !Number.isNaN(Date.parse(body.date_created)) &&
    (typeof data?.id === "string" || typeof data?.id === "number");
}

function isOfficialSubscriptionSimulator(
  body: Record<string, unknown>,
  type: unknown,
  data: Record<string, unknown> | undefined,
): boolean {
  return (
      type === "subscription_preapproval" ||
      type === "subscription_authorized_payment" ||
      type === "subscription_preapproval_plan"
    ) &&
    body.id === "123456" &&
    typeof body.application_id === "string" &&
    typeof body.entity === "string" &&
    typeof body.version === "number" &&
    Boolean(data) &&
    (typeof data?.id === "string" || typeof data?.id === "number");
}

export function providerPaymentEnvironmentMatches(
  environment: "test" | "production",
  providerLiveMode: boolean,
): boolean {
  // Seller test accounts may report live_mode=true even though the request
  // was created with test credentials. Production still requires live_mode.
  return environment === "test" || providerLiveMode;
}

export function shouldReconcileCheckoutOrder(
  status: unknown,
  billingMode: unknown,
): boolean {
  return billingMode === "one_time" ||
    (billingMode === "recurring" && status !== "approved");
}

export function providerSearchDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("invalid_payment_order_date");
  }
  return date.toISOString();
}

export interface MercadoPagoWebhookConfig {
  accessToken: string;
  webhookSecret: string;
  environment: "test" | "production";
}

export function mercadoPagoConfig(): MercadoPagoConfig {
  const enabled = optionalBooleanEnv("MERCADO_PAGO_ENABLED", false);
  if (!enabled) {
    return {
      enabled: false,
      accessToken: "",
      publicKey: "",
      webhookSecret: "",
      environment: "test",
      monthlyPlanId: "",
      returnBaseUrl: "",
      notificationUrl: "",
      testPayerEmail: "",
    };
  }

  const environment = requiredEnv("MERCADO_PAGO_ENVIRONMENT");
  if (environment !== "test" && environment !== "production") {
    throw new Error("invalid_payment_environment");
  }

  const returnBaseUrl = validHttpsUrl(
    requiredEnv("MERCADO_PAGO_RETURN_BASE_URL"),
    "MERCADO_PAGO_RETURN_BASE_URL",
  );
  const notificationUrl = validHttpsUrl(
    Deno.env.get("MERCADO_PAGO_NOTIFICATION_URL")?.trim() ??
      `${requiredEnv("SUPABASE_URL")}/functions/v1/mercado-pago-webhook`,
    "MERCADO_PAGO_NOTIFICATION_URL",
  );
  const testPayerEmail = Deno.env.get("MERCADO_PAGO_TEST_PAYER_EMAIL")?.trim() ?? "";

  return {
    enabled: true,
    accessToken: requiredEnv("MERCADO_PAGO_ACCESS_TOKEN"),
    publicKey: requiredEnv("MERCADO_PAGO_PUBLIC_KEY"),
    webhookSecret: requiredEnv("MERCADO_PAGO_WEBHOOK_SECRET"),
    environment,
    monthlyPlanId: Deno.env.get("MERCADO_PAGO_MONTHLY_PLAN_ID")?.trim() ?? "",
    returnBaseUrl,
    notificationUrl,
    testPayerEmail,
  };
}

export function monthlyCheckoutIntent(
  order: CheckoutOrder,
  config: MercadoPagoConfig,
): Record<string, unknown> {
  if (
    order.billing_mode !== "recurring" ||
    order.product_code !== COMMERCIAL_PLANS.monthly.productCode ||
    order.amount_cents !== COMMERCIAL_PLANS.monthly.amountCents ||
    order.access_days !== COMMERCIAL_PLANS.monthly.accessDays
  ) {
    throw new Error("invalid_commercial_plan");
  }
  if (!/^[A-Za-z0-9_-]{16,200}$/.test(config.publicKey)) {
    throw new Error("mercado_pago_public_key_not_configured");
  }
  const intent: Record<string, unknown> = {
    order_id: order.order_id,
    checkout_type: "card",
    public_key: config.publicKey,
    environment: config.environment,
    status: "card_required",
  };
  if (config.environment === "test") {
    intent.payer_email = config.testPayerEmail;
  }
  return intent;
}

export function payerEmailForCheckout(
  config: MercadoPagoConfig,
  userEmail: string,
): string {
  const payerEmail = config.environment === "test"
    ? config.testPayerEmail.trim()
    : userEmail.trim();
  if (!payerEmail || !payerEmail.includes("@")) {
    throw new Error("mercado_pago_test_payer_email_not_configured");
  }
  return payerEmail;
}

export function mercadoPagoWebhookConfig(): MercadoPagoWebhookConfig {
  const environment = requiredEnv("MERCADO_PAGO_ENVIRONMENT");
  if (environment !== "test" && environment !== "production") {
    throw new Error("invalid_payment_environment");
  }
  return {
    accessToken: requiredEnv("MERCADO_PAGO_ACCESS_TOKEN"),
    webhookSecret: requiredEnv("MERCADO_PAGO_WEBHOOK_SECRET"),
    environment,
  };
}

function validHttpsUrl(raw: string, field: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname === "localhost") {
    throw new Error(`Invalid HTTPS URL: ${field}`);
  }
  return url.toString().replace(/\/$/, "");
}

export function buildPreferenceBody(
  order: CheckoutOrder,
  payerEmail: string,
  config: MercadoPagoConfig,
): Record<string, unknown> {
  const plan = Object.values(COMMERCIAL_PLANS).find(
    (candidate) => candidate.productCode === order.product_code,
  );
  if (
    !plan || plan.billingMode !== "one_time" || order.billing_mode !== "one_time" ||
    plan.amountCents !== order.amount_cents ||
    plan.accessDays !== order.access_days
  ) {
    throw new Error("invalid_commercial_plan");
  }
  return {
    items: [{
      id: plan.productCode,
      title: plan.title,
      quantity: 1,
      currency_id: "BRL",
      unit_price: order.amount_cents / 100,
    }],
    payment_methods: {
      installments: plan.installments,
      excluded_payment_types: [
        { id: "bank_transfer" },
        { id: "ticket" },
      ],
    },
    external_reference: order.external_reference,
    notification_url: config.notificationUrl,
    back_urls: {
      success: `${config.returnBaseUrl}/pagamento/sucesso`,
      pending: `${config.returnBaseUrl}/pagamento/pendente`,
      failure: `${config.returnBaseUrl}/pagamento/falha`,
    },
    auto_return: "approved",
    statement_descriptor: "RESUMOSELECT",
    metadata: {
      order_id: order.order_id,
      product_code: plan.productCode,
    },
  };
}

export function buildSubscriptionBody(
  order: CheckoutOrder,
  payerEmail: string,
  config: MercadoPagoConfig,
  cardTokenId: string,
): Record<string, unknown> {
  const plan = Object.values(COMMERCIAL_PLANS).find(
    (candidate) => candidate.productCode === order.product_code,
  );
  if (
    !plan || plan.billingMode !== "recurring" || order.billing_mode !== "recurring" ||
    plan.amountCents !== order.amount_cents || plan.accessDays !== order.access_days
  ) {
    throw new Error("invalid_commercial_plan");
  }
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(cardTokenId)) {
    throw new Error("invalid_card_token");
  }
  const monthlyPlanId = config.monthlyPlanId.trim();
  const body: Record<string, unknown> = {
    reason: plan.title,
    external_reference: order.external_reference,
    payer_email: payerEmail,
    card_token_id: cardTokenId,
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      transaction_amount: order.amount_cents / 100,
      currency_id: "BRL",
    },
    notification_url: config.notificationUrl,
    back_url: `${config.returnBaseUrl}/pagamento/sucesso`,
    status: "authorized",
  };
  if (monthlyPlanId) body.preapproval_plan_id = monthlyPlanId;
  return body;
}

export function buildSubscriptionPlanBody(
  config: MercadoPagoConfig,
): Record<string, unknown> {
  if (!config.enabled) throw new Error("payments_disabled");
  return {
    reason: COMMERCIAL_PLANS.monthly.title,
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      transaction_amount: COMMERCIAL_PLANS.monthly.amountCents / 100,
      currency_id: "BRL",
    },
    payment_methods_allowed: {
      payment_types: [{ id: "credit_card" }],
      payment_methods: [],
    },
    back_url: `${config.returnBaseUrl}/pagamento/sucesso`,
  };
}

export async function createPreference(
  order: CheckoutOrder,
  payerEmail: string,
  config: MercadoPagoConfig,
  fetcher: typeof fetch = fetch,
): Promise<PreferenceResult> {
  if (!config.enabled) throw new Error("payments_disabled");
  const response = await fetcher(`${API_BASE}/checkout/preferences`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.accessToken}`,
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify(buildPreferenceBody(order, payerEmail, config)),
  });
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure("mercado_pago_preference_failed", response.status, body);
  }

  const id = typeof body?.id === "string" ? body.id : "";
  const preferredUrl = config.environment === "production"
    ? body?.init_point
    : body?.sandbox_init_point ?? body?.init_point;
  const checkoutUrl = typeof preferredUrl === "string" ? preferredUrl : "";
  if (!id || !checkoutUrl.startsWith("https://")) {
    throw new Error("mercado_pago_invalid_preference");
  }
  return { id, checkoutUrl };
}

export async function createSubscription(
  order: CheckoutOrder,
  payerEmail: string,
  config: MercadoPagoConfig,
  cardTokenId: string,
  fetcher: typeof fetch = fetch,
): Promise<SubscriptionResult> {
  if (!config.enabled) throw new Error("payments_disabled");
  const response = await fetcher(`${API_BASE}/preapproval`, {
    method: "POST",
    headers: {
      ...providerHeaders(config),
      "x-idempotency-key": order.order_id,
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify(
      buildSubscriptionBody(order, payerEmail, config, cardTokenId),
    ),
  });
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure("mercado_pago_subscription_failed", response.status, body);
  }

  const id = typeof body?.id === "string" ? body.id : "";
  const status = body?.status;
  if (!id || status !== "authorized") {
    throw new Error("mercado_pago_invalid_subscription");
  }
  return { id, status };
}

export async function createPayment(
  order: CheckoutOrder,
  input: MercadoPagoWebPaymentInput,
  config: MercadoPagoConfig,
  fetcher: typeof fetch = fetch,
): Promise<MercadoPagoPayment> {
  const plan = Object.values(COMMERCIAL_PLANS).find(
    (candidate) => candidate.productCode === order.product_code,
  );
  if (
    !plan || plan.billingMode !== "one_time" || order.billing_mode !== "one_time" ||
    plan.amountCents !== order.amount_cents || plan.accessDays !== order.access_days
  ) {
    throw new Error("invalid_commercial_plan");
  }
  const response = await fetcher(`${API_BASE}/v1/orders`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.accessToken}`,
      "content-type": "application/json",
      "x-idempotency-key": order.order_id,
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      type: "online",
      processing_mode: "automatic",
      total_amount: (order.amount_cents / 100).toFixed(2),
      external_reference: order.external_reference,
      payer: {
        email: input.payerEmail,
        identification: {
          type: input.identificationType,
          number: input.identificationNumber,
        },
      },
      transactions: {
        payments: [{
          amount: (order.amount_cents / 100).toFixed(2),
          payment_method: {
            id: input.paymentMethodId,
            type: "credit_card",
            token: input.token,
            installments: input.installments,
          },
        }],
      },
    }),
  });
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    if (response.status === 402) {
      throw new Error("mercado_pago_payment_rejected");
    }
    throw providerFailure("mercado_pago_payment_failed", response.status, body);
  }
  return parseOrderPayment(body, config.environment, order.currency);
}

export async function fetchOrder(
  orderId: string,
  accessToken: string,
  environment: "test" | "production",
  currency = "BRL",
  fetcher: typeof fetch = fetch,
): Promise<MercadoPagoPayment> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(orderId)) {
    throw new Error("invalid_payment_notification");
  }
  const response = await fetcher(
    `${API_BASE}/v1/orders/${encodeURIComponent(orderId)}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure("mercado_pago_order_fetch_failed", response.status, body);
  }
  return parseOrderPayment(body, environment, currency);
}

function validSubscriptionId(subscriptionId: string): boolean {
  return /^[A-Za-z0-9_-]{1,100}$/.test(subscriptionId);
}

function providerDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new Error("mercado_pago_invalid_subscription");
  }
  return value;
}

function providerAmount(value: unknown): number {
  const amount = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
    ? Number(value)
    : Number.NaN;
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("mercado_pago_invalid_payment");
  }
  return amount;
}

function parseOrderPayment(
  body: Record<string, unknown> | null,
  environment: "test" | "production",
  currency: string,
): MercadoPagoPayment {
  const transactions = body?.transactions;
  const transaction = transactions && typeof transactions === "object"
    ? transactions as Record<string, unknown>
    : null;
  const payments = transaction?.payments;
  const payment = Array.isArray(payments) && payments[0] &&
      typeof payments[0] === "object"
    ? payments[0] as Record<string, unknown>
    : null;
  const rawId = payment?.id;
  const paymentId = typeof rawId === "string" || typeof rawId === "number"
    ? String(rawId)
    : "";
  const providerStatus = typeof payment?.status === "string"
    ? payment.status
    : typeof body?.status === "string"
    ? body.status
    : "";
  const externalReference = typeof body?.external_reference === "string"
    ? body.external_reference
    : null;
  const lastUpdated = typeof body?.last_updated_date === "string"
    ? body.last_updated_date
    : null;
  const rawAmount = payment?.amount ?? body?.total_amount;
  if (
    !body?.id ||
    !paymentId ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(paymentId) ||
    !providerStatus ||
    !externalReference
  ) {
    throw new Error("mercado_pago_invalid_payment");
  }
  const normalizedStatus = normalizedPaymentStatus(providerStatus);
  return {
    id: paymentId,
    status: normalizedStatus,
    status_detail: typeof payment?.status_detail === "string"
      ? payment.status_detail
      : typeof body?.status_detail === "string"
      ? body.status_detail
      : null,
    external_reference: externalReference,
    transaction_amount: providerAmount(rawAmount),
    currency_id: currency,
    live_mode: environment === "production",
    date_approved: normalizedStatus === "approved" ? lastUpdated : null,
    date_last_updated: lastUpdated,
  };
}

function parseSubscription(
  body: Record<string, unknown> | null,
  subscriptionId: string,
): MercadoPagoSubscription {
  const autoRecurring = body?.auto_recurring;
  const recurring = autoRecurring && typeof autoRecurring === "object"
    ? autoRecurring as Record<string, unknown>
    : null;
  const rawAmount = recurring?.transaction_amount;
  const transactionAmount = typeof rawAmount === "number"
    ? rawAmount
    : typeof rawAmount === "string" && rawAmount.trim()
      ? Number(rawAmount)
      : Number.NaN;
  const status = body?.status;
  if (
    body?.id !== subscriptionId ||
    !(status === "pending" || status === "authorized" ||
      status === "paused" || status === "cancelled") ||
    !Number.isFinite(transactionAmount) || transactionAmount <= 0 ||
    recurring?.currency_id !== "BRL"
  ) {
    throw new Error("mercado_pago_invalid_subscription");
  }
  return {
    id: subscriptionId,
    status,
    nextPaymentDate: providerDate(body.next_payment_date),
    transactionAmount,
    currencyId: "BRL",
    dateCreated: providerDate(body.date_created),
    lastModified: providerDate(body.last_modified),
  };
}

export async function fetchSubscription(
  subscriptionId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<MercadoPagoSubscription> {
  if (!validSubscriptionId(subscriptionId)) {
    throw new Error("invalid_subscription_id");
  }
  const response = await fetcher(
    `${API_BASE}/preapproval/${encodeURIComponent(subscriptionId)}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure(
      "mercado_pago_subscription_fetch_failed",
      response.status,
      body,
    );
  }
  return parseSubscription(body, subscriptionId);
}

export async function cancelSubscription(
  subscriptionId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
  fallback: MercadoPagoSubscription | null = null,
): Promise<MercadoPagoSubscription> {
  if (!validSubscriptionId(subscriptionId)) {
    throw new Error("invalid_subscription_id");
  }
  const response = await fetcher(
    `${API_BASE}/preapproval/${encodeURIComponent(subscriptionId)}`,
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ status: "paused" }),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure(
      "mercado_pago_subscription_cancel_failed",
      response.status,
      body,
    );
  }
  if (body?.id !== subscriptionId || body?.status !== "paused") {
    throw new Error("mercado_pago_invalid_subscription");
  }
  try {
    return parseSubscription(body, subscriptionId);
  } catch (error) {
    if (!fallback || fallback.id !== subscriptionId) throw error;
    return {
      ...fallback,
      status: "paused",
      nextPaymentDate: null,
      lastModified: providerDate(body.last_modified) ?? fallback.lastModified,
    };
  }
}

export async function resumeSubscription(
  subscriptionId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
  fallback: MercadoPagoSubscription | null = null,
): Promise<MercadoPagoSubscription> {
  if (!validSubscriptionId(subscriptionId)) {
    throw new Error("invalid_subscription_id");
  }
  const response = await fetcher(
    `${API_BASE}/preapproval/${encodeURIComponent(subscriptionId)}`,
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ status: "authorized" }),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure(
      "mercado_pago_subscription_resume_failed",
      response.status,
      body,
    );
  }
  if (body?.id !== subscriptionId || body?.status !== "authorized") {
    throw new Error("mercado_pago_invalid_subscription");
  }
  try {
    return parseSubscription(body, subscriptionId);
  } catch (error) {
    if (!fallback || fallback.id !== subscriptionId) throw error;
    return {
      ...fallback,
      status: "authorized",
      nextPaymentDate: providerDate(body.next_payment_date) ?? fallback.nextPaymentDate,
      lastModified: providerDate(body.last_modified) ?? fallback.lastModified,
    };
  }
}

export async function createSubscriptionPlan(
  config: MercadoPagoConfig,
  fetcher: typeof fetch = fetch,
): Promise<SubscriptionPlanResult> {
  if (!config.enabled) throw new Error("payments_disabled");
  const response = await fetcher(`${API_BASE}/preapproval_plan`, {
    method: "POST",
    headers: providerHeaders(config),
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify(buildSubscriptionPlanBody(config)),
  });
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw providerFailure("mercado_pago_monthly_plan_failed", response.status, body);
  }

  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!id) throw new Error("mercado_pago_invalid_monthly_plan");
  return { id };
}

export function parseNotification(value: unknown): PaymentNotification {
  if (!value || typeof value !== "object") {
    throw new Error("invalid_payment_notification");
  }
  const body = value as Record<string, unknown>;
  const data = body.data && typeof body.data === "object"
    ? body.data as Record<string, unknown>
    : undefined;
  const type = body.type;
  const hasNotificationId = typeof body.id === "string" ||
    typeof body.id === "number";
  const hasLiveMode = typeof body.live_mode === "boolean";
  // The official simulator sends the complete Order resource in data and
  // omits the top-level notification id. It never changes commercial state,
  // so normalize only this recognizable simulator envelope.
  const officialSimulator = !hasNotificationId &&
    type === "order" &&
    isOfficialOrderSimulatorData(data);
  const realOrderResource = !hasNotificationId &&
    type === "order" &&
    isRealOrderNotificationWithoutNotificationId(body, data);
  const officialSubscriptionSimulator = !hasLiveMode &&
    isOfficialSubscriptionSimulator(body, type, data);
  if (
    !(
      type === "payment" ||
      type === "order" ||
      type === "subscription_preapproval" ||
      type === "subscription_authorized_payment" ||
      type === "subscription_preapproval_plan"
    ) ||
    (!hasNotificationId && !officialSimulator && !realOrderResource) ||
    typeof body.action !== "string" ||
    (!hasLiveMode && !officialSubscriptionSimulator) ||
    !data ||
    (typeof data.id !== "string" && typeof data.id !== "number")
  ) {
    throw new Error("invalid_payment_notification");
  }
  if (officialSimulator) {
    return { ...body, id: "123456" } as unknown as PaymentNotification;
  }
  if (realOrderResource) {
    return {
      ...body,
      id: `order:${String(data?.id)}:${body.action}:${body.date_created}`,
    } as unknown as PaymentNotification;
  }
  if (officialSubscriptionSimulator) {
    return { ...body, live_mode: false } as unknown as PaymentNotification;
  }
  return body as unknown as PaymentNotification;
}

function parseSignature(value: string): { timestamp: string; hash: string } {
  const parts = new Map(
    value.split(",").map((part) => {
      const separator = part.indexOf("=");
      return [
        part.slice(0, separator).trim(),
        part.slice(separator + 1).trim(),
      ];
    }),
  );
  const timestamp = parts.get("ts") ?? "";
  const hash = (parts.get("v1") ?? "").toLowerCase();
  if (!/^[0-9]{1,20}$/.test(timestamp) || !HEX_64.test(hash)) {
    throw new Error("invalid_webhook_signature");
  }
  return { timestamp, hash };
}

function hex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeHexEquals(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function verifyWebhookSignature(input: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
}): Promise<void> {
  if (!input.xSignature || !input.xRequestId || !input.dataId || !input.secret) {
    throw new Error("invalid_webhook_signature");
  }
  const { timestamp, hash } = parseSignature(input.xSignature);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(input.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const manifests = [
    `id:${input.dataId};request-id:${input.xRequestId};ts:${timestamp};`,
  ];
  const lowerDataId = input.dataId.toLowerCase();
  if (lowerDataId !== input.dataId) {
    manifests.push(
      `id:${lowerDataId};request-id:${input.xRequestId};ts:${timestamp};`,
    );
  }
  const calculated = await Promise.all(manifests.map(async (manifest) =>
    hex(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)),
    )
  ));
  if (!calculated.some((candidate) => constantTimeHexEquals(candidate, hash))) {
    throw new Error("invalid_webhook_signature");
  }
}

export async function fetchPayment(
  paymentId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<MercadoPagoPayment> {
  if (!/^[0-9]{1,40}$/.test(paymentId)) {
    throw new Error("invalid_payment_notification");
  }
  const response = await fetcher(
    `${API_BASE}/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) {
    throw new Error(`mercado_pago_payment_fetch_failed:${response.status}`);
  }
  const body = await response.json() as Record<string, unknown>;
  const transactionAmount = typeof body.transaction_amount === "number"
    ? body.transaction_amount
    : typeof body.transaction_amount === "string"
    ? Number(body.transaction_amount)
    : Number.NaN;
  const payment = {
    ...body,
    transaction_amount: transactionAmount,
  } as unknown as MercadoPagoPayment;
  if (
    String(payment.id) !== paymentId ||
    typeof payment.status !== "string" ||
    typeof payment.transaction_amount !== "number" ||
    !Number.isFinite(payment.transaction_amount) ||
    typeof payment.currency_id !== "string" ||
    typeof payment.live_mode !== "boolean"
  ) {
    throw new Error("mercado_pago_invalid_payment");
  }
  return payment;
}

export async function searchPaymentsByExternalReference(
  externalReference: string,
  accessToken: string,
  beginDate: string,
  endDate: string,
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(externalReference)) {
    throw new Error("invalid_payment_notification");
  }
  const query = new URLSearchParams({
    sort: "date_created",
    criteria: "desc",
    external_reference: externalReference,
    range: "date_created",
    begin_date: beginDate,
    end_date: endDate,
  });
  const response = await fetcher(
    `${API_BASE}/v1/payments/search?${query.toString()}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw new Error(`mercado_pago_payment_search_failed:${response.status}`);
  }
  if (!Array.isArray(body?.results)) return [];

  return body.results.flatMap((item): string[] => {
    if (!item || typeof item !== "object") return [];
    const rawId = (item as Record<string, unknown>).id;
    if (
      (typeof rawId !== "string" && typeof rawId !== "number") ||
      !/^[0-9]{1,40}$/.test(String(rawId))
    ) return [];
    return [String(rawId)];
  });
}

export async function searchOrdersByExternalReference(
  externalReference: string,
  accessToken: string,
  beginDate: string,
  endDate: string,
  fetcher: typeof fetch = fetch,
): Promise<string[]> {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(externalReference)) {
    throw new Error("invalid_payment_notification");
  }
  const query = new URLSearchParams({
    begin_date: beginDate,
    end_date: endDate,
    external_reference: externalReference,
    page: "1",
    page_size: "20",
    sort_by: "created_date",
    sort_order: "desc",
    type: "online",
  });
  const response = await fetcher(
    `${API_BASE}/v1/orders?${query.toString()}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw new Error(`mercado_pago_order_search_failed:${response.status}`);
  }
  if (!Array.isArray(body?.data)) return [];

  return body.data.flatMap((item): string[] => {
    if (!item || typeof item !== "object") return [];
    const rawId = (item as Record<string, unknown>).id;
    if (
      (typeof rawId !== "string" && typeof rawId !== "number") ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(String(rawId))
    ) return [];
    return [String(rawId)];
  });
}

export async function fetchAuthorizedPayment(
  invoiceId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<MercadoPagoAuthorizedPayment> {
  if (!/^[0-9]{1,40}$/.test(invoiceId)) {
    throw new Error("invalid_payment_notification");
  }
  const response = await fetcher(
    `${API_BASE}/authorized_payments/${encodeURIComponent(invoiceId)}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw new Error(
      `mercado_pago_authorized_payment_fetch_failed:${response.status}`,
    );
  }

  const nestedPayment = body?.payment;
  const paymentId = nestedPayment && typeof nestedPayment === "object"
    ? (nestedPayment as Record<string, unknown>).id
    : null;
  const id = body?.id;
  const externalReference = typeof body?.external_reference === "string" ||
      typeof body?.external_reference === "number"
    ? String(body.external_reference)
    : null;
  if (
    (typeof id !== "string" && typeof id !== "number") ||
    String(id) !== invoiceId ||
    (typeof paymentId !== "string" && typeof paymentId !== "number") ||
    !/^[0-9]{1,40}$/.test(String(paymentId))
  ) {
    throw new Error("mercado_pago_invalid_authorized_payment");
  }
  return {
    id: invoiceId,
    paymentId: String(paymentId),
    externalReference,
  };
}

export async function searchAuthorizedPayments(
  subscriptionId: string,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<MercadoPagoAuthorizedInvoiceSummary[]> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(subscriptionId)) {
    throw new Error("invalid_payment_notification");
  }
  const query = new URLSearchParams({ preapproval_id: subscriptionId });
  const response = await fetcher(
    `${API_BASE}/authorized_payments/search?${query.toString()}`,
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body = await response.json().catch(() => null) as
    | Record<string, unknown>
    | null;
  if (!response.ok) {
    throw new Error(
      `mercado_pago_authorized_payments_search_failed:${response.status}`,
    );
  }
  if (!Array.isArray(body?.results)) return [];

  return body.results.flatMap((item): MercadoPagoAuthorizedInvoiceSummary[] => {
    if (!item || typeof item !== "object") return [];
    const invoice = item as Record<string, unknown>;
    const rawId = invoice.id;
    if (
      (typeof rawId !== "string" && typeof rawId !== "number") ||
      !/^[0-9]{1,40}$/.test(String(rawId))
    ) return [];

    const nestedPayment = invoice.payment;
    const payment = nestedPayment && typeof nestedPayment === "object"
      ? nestedPayment as Record<string, unknown>
      : null;
    const rawPaymentId = payment?.id;
    const paymentId = (typeof rawPaymentId === "string" ||
        typeof rawPaymentId === "number") &&
        /^[0-9]{1,40}$/.test(String(rawPaymentId))
      ? String(rawPaymentId)
      : null;
    const rawAmount = invoice.transaction_amount;
    const transactionAmount = typeof rawAmount === "number"
      ? rawAmount
      : typeof rawAmount === "string" && Number.isFinite(Number(rawAmount))
      ? Number(rawAmount)
      : null;
    const externalReference = typeof invoice.external_reference === "string" ||
        typeof invoice.external_reference === "number"
      ? String(invoice.external_reference)
      : null;
    const currencyId = typeof invoice.currency_id === "string"
      ? invoice.currency_id
      : null;
    const paymentStatus = typeof payment?.status === "string"
      ? payment.status
      : null;
    const providerUpdatedAt = typeof invoice.last_modified === "string"
      ? invoice.last_modified
      : typeof invoice.date_created === "string"
      ? invoice.date_created
      : null;

    return [{
      id: String(rawId),
      externalReference,
      transactionAmount,
      currencyId,
      paymentId,
      paymentStatus,
      providerUpdatedAt,
    }];
  });
}

export function amountInCents(amount: number): number {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("mercado_pago_invalid_payment");
  }
  return cents;
}

export async function sha256Hex(value: string): Promise<string> {
  return hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}
