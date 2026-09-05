import {
  amountInCents,
  type MercadoPagoSubscription,
} from "./mercado_pago.ts";

export type SubscriptionLifecycle =
  | "awaiting_first_charge"
  | "active"
  | "cancellation_scheduled"
  | "past_due"
  | "ended";

export interface StoredSubscription {
  orderId: string;
  subscriptionId: string;
  lifecycle: SubscriptionLifecycle;
  planCode: "resumoselect_pro_30d";
  amountCents: number;
  currency: "BRL";
  lastPaymentAt: string | null;
  nextPaymentAt: string | null;
  accessUntil: string | null;
  cancelledAt: string | null;
  canCancel: boolean;
  canResume: boolean;
}

const LIFECYCLES = new Set<SubscriptionLifecycle>([
  "awaiting_first_charge",
  "active",
  "cancellation_scheduled",
  "past_due",
  "ended",
]);

function nullableDate(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new Error("invalid_subscription_summary");
  }
  return value;
}

export function publicOneTimePaymentSummary(value: unknown) {
  if (!value || typeof value !== "object") {
    throw new Error("invalid_one_time_payment_summary");
  }
  const payment = value as Record<string, unknown>;
  if (
    typeof payment.id !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(payment.id) ||
    payment.product_code !== "resumoselect_pro_365d" ||
    typeof payment.expected_amount_cents !== "number" ||
    !Number.isSafeInteger(payment.expected_amount_cents) ||
    payment.expected_amount_cents !== 15990 ||
    payment.currency !== "BRL"
  ) {
    throw new Error("invalid_one_time_payment_summary");
  }
  return {
    order_id: payment.id,
    plan_code: "resumoselect_pro_365d" as const,
    amount_cents: payment.expected_amount_cents,
    currency: "BRL" as const,
    paid_at: nullableDate(payment.approved_at),
    access_until: nullableDate(payment.access_until),
  };
}

export function parseStoredSubscription(value: unknown): StoredSubscription {
  if (!value || typeof value !== "object") {
    throw new Error("invalid_subscription_summary");
  }
  const stored = value as Record<string, unknown>;
  if (
    typeof stored.order_id !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(stored.order_id) ||
    typeof stored.subscription_id !== "string" ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(stored.subscription_id) ||
    typeof stored.lifecycle !== "string" ||
    !LIFECYCLES.has(stored.lifecycle as SubscriptionLifecycle) ||
    stored.plan_code !== "resumoselect_pro_30d" ||
    typeof stored.amount_cents !== "number" ||
    !Number.isSafeInteger(stored.amount_cents) ||
    stored.amount_cents <= 0 ||
    stored.currency !== "BRL" ||
    typeof stored.can_cancel !== "boolean"
  ) {
    throw new Error("invalid_subscription_summary");
  }
  return {
    orderId: stored.order_id,
    subscriptionId: stored.subscription_id,
    lifecycle: stored.lifecycle as SubscriptionLifecycle,
    planCode: "resumoselect_pro_30d",
    amountCents: stored.amount_cents,
    currency: "BRL",
    lastPaymentAt: nullableDate(stored.last_payment_at),
    nextPaymentAt: nullableDate(stored.next_payment_at),
    accessUntil: nullableDate(stored.access_until),
    cancelledAt: nullableDate(stored.cancelled_at),
    canCancel: stored.can_cancel,
    canResume: stored.can_resume === true,
  };
}

export function publicSubscriptionSummary(subscription: StoredSubscription) {
  return {
    lifecycle: subscription.lifecycle,
    plan_code: subscription.planCode,
    amount_cents: subscription.amountCents,
    currency: subscription.currency,
    last_payment_at: subscription.lastPaymentAt,
    next_payment_at: subscription.nextPaymentAt,
    access_until: subscription.accessUntil,
    cancelled_at: subscription.cancelledAt,
    can_cancel: subscription.canCancel,
    can_resume: subscription.canResume,
  };
}

export function subscriptionSyncInput(
  stored: StoredSubscription,
  provider: MercadoPagoSubscription,
  now = new Date().toISOString(),
) {
  if (
    provider.id !== stored.subscriptionId ||
    amountInCents(provider.transactionAmount) !== stored.amountCents ||
    provider.currencyId !== stored.currency
  ) {
    throw new Error("subscription_provider_mismatch");
  }
  return {
    p_order_id: stored.orderId,
    p_provider_status: provider.status,
    p_next_payment_at: provider.status === "cancelled"
      ? null
      : provider.nextPaymentDate,
    p_cancelled_at: provider.status === "cancelled"
      ? provider.lastModified ?? now
      : null,
  };
}

export type CancellableSubscriptionOrder = {
  orderId: string;
  subscriptionId: string;
  amountCents: number;
  currency: "BRL";
};

export function selectCancellableSubscriptionOrders(
  value: unknown,
  now = new Date().toISOString(),
): CancellableSubscriptionOrder[] {
  if (!Array.isArray(value) || Number.isNaN(Date.parse(now))) {
    throw new Error("invalid_subscription_orders");
  }
  const nowMs = Date.parse(now);
  return value.flatMap((item): CancellableSubscriptionOrder[] => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const accessUntil = row.access_until;
    const accessUntilMs = typeof accessUntil === "string"
      ? Date.parse(accessUntil)
      : Number.NaN;
    const pending = row.status === "pending";
    const paidActive = row.status === "approved"
      && Number.isFinite(accessUntilMs)
      && accessUntilMs > nowMs;
    if (
      row.provider_subscription_status === "cancelled" ||
      (!pending && !paidActive) ||
      typeof row.id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(row.id) ||
      typeof row.provider_subscription_id !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(row.provider_subscription_id) ||
      row.expected_amount_cents !== 1990 ||
      row.currency !== "BRL"
    ) return [];
    return [{
      orderId: row.id,
      subscriptionId: row.provider_subscription_id,
      amountCents: 1990,
      currency: "BRL",
    }];
  });
}
