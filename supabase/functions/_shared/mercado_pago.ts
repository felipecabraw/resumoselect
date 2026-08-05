import {
  optionalBooleanEnv,
  requiredEnv,
} from "./env.ts";

const API_BASE = "https://api.mercadopago.com";
const HEX_64 = /^[0-9a-f]{64}$/;

export interface MercadoPagoConfig {
  enabled: boolean;
  accessToken: string;
  webhookSecret: string;
  environment: "test" | "production";
  returnBaseUrl: string;
  notificationUrl: string;
}

export const COMMERCIAL_PLANS = {
  monthly: {
    productCode: "resumoselect_pro_30d",
    amountCents: 1990,
    accessDays: 30,
    installments: 1,
    title: "ResumoSelect Pro - 30 dias",
  },
  annual: {
    productCode: "resumoselect_pro_365d",
    amountCents: 15990,
    accessDays: 365,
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
  currency: "BRL";
  environment: "test" | "production";
  status: string;
}

export interface PreferenceResult {
  id: string;
  checkoutUrl: string;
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

export interface PaymentNotification {
  id: string | number;
  action: string;
  type: string;
  live_mode: boolean;
  date_created?: string;
  data: { id: string | number };
}

export interface MercadoPagoWebhookConfig {
  accessToken: string;
  webhookSecret: string;
}

export function mercadoPagoConfig(): MercadoPagoConfig {
  const enabled = optionalBooleanEnv("MERCADO_PAGO_ENABLED", false);
  if (!enabled) {
    return {
      enabled: false,
      accessToken: "",
      webhookSecret: "",
      environment: "test",
      returnBaseUrl: "",
      notificationUrl: "",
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

  return {
    enabled: true,
    accessToken: requiredEnv("MERCADO_PAGO_ACCESS_TOKEN"),
    webhookSecret: requiredEnv("MERCADO_PAGO_WEBHOOK_SECRET"),
    environment,
    returnBaseUrl,
    notificationUrl,
  };
}

export function mercadoPagoWebhookConfig(): MercadoPagoWebhookConfig {
  return {
    accessToken: requiredEnv("MERCADO_PAGO_ACCESS_TOKEN"),
    webhookSecret: requiredEnv("MERCADO_PAGO_WEBHOOK_SECRET"),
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
    !plan || plan.amountCents !== order.amount_cents ||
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
    payer: { email: payerEmail },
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
    throw new Error(`mercado_pago_preference_failed:${response.status}`);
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

export function parseNotification(value: unknown): PaymentNotification {
  if (!value || typeof value !== "object") {
    throw new Error("invalid_payment_notification");
  }
  const body = value as Record<string, unknown>;
  const data = body.data as Record<string, unknown> | undefined;
  if (
    body.type !== "payment" ||
    (typeof body.id !== "string" && typeof body.id !== "number") ||
    typeof body.action !== "string" ||
    typeof body.live_mode !== "boolean" ||
    !data ||
    (typeof data.id !== "string" && typeof data.id !== "number")
  ) {
    throw new Error("invalid_payment_notification");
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
  const manifest =
    `id:${input.dataId.toLowerCase()};request-id:${input.xRequestId};ts:${timestamp};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(input.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const calculated = hex(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)),
  );
  if (!constantTimeHexEquals(calculated, hash)) {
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
  const payment = await response.json() as MercadoPagoPayment;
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
