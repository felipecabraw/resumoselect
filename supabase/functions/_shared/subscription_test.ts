import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.14";

import {
  parseStoredSubscription,
  publicOneTimePaymentSummary,
  publicSubscriptionSummary,
  selectCancellableSubscriptionOrders,
  subscriptionSyncInput,
} from "./subscription.ts";

const stored = {
  order_id: "54000000-0000-4000-8000-000000000001",
  subscription_id: "preapproval-test-1",
  lifecycle: "active",
  plan_code: "resumoselect_pro_30d",
  amount_cents: 1990,
  currency: "BRL",
  last_payment_at: "2026-08-25T13:01:48.000Z",
  next_payment_at: null,
  access_until: "2026-10-01T12:00:37.000Z",
  cancelled_at: null,
  can_cancel: true,
  can_resume: false,
};

Deno.test("parses the server-owned canonical subscription", () => {
  assertEquals(parseStoredSubscription(stored), {
    orderId: stored.order_id,
    subscriptionId: stored.subscription_id,
    lifecycle: "active",
    planCode: "resumoselect_pro_30d",
    amountCents: 1990,
    currency: "BRL",
    lastPaymentAt: stored.last_payment_at,
    nextPaymentAt: null,
    accessUntil: stored.access_until,
    cancelledAt: null,
    canCancel: true,
    canResume: false,
  });
});

Deno.test("public summary excludes provider and order identifiers", () => {
  const summary = publicSubscriptionSummary(parseStoredSubscription(stored));
  assertEquals(summary, {
    lifecycle: "active",
    plan_code: "resumoselect_pro_30d",
    amount_cents: 1990,
    currency: "BRL",
    last_payment_at: stored.last_payment_at,
    next_payment_at: null,
    access_until: stored.access_until,
    cancelled_at: null,
    can_cancel: true,
    can_resume: false,
  });
});

Deno.test("publishes only the safe fields for a confirmed annual payment", () => {
  assertEquals(publicOneTimePaymentSummary({
    id: "52000000-0000-4000-8000-000000000001",
    product_code: "resumoselect_pro_365d",
    expected_amount_cents: 15990,
    currency: "BRL",
    approved_at: "2026-08-26T15:00:00.000Z",
    access_until: "2027-08-26T15:00:00.000Z",
    provider_payment_id: "174431466411",
    external_reference: "rs_private",
  }), {
    order_id: "52000000-0000-4000-8000-000000000001",
    plan_code: "resumoselect_pro_365d",
    amount_cents: 15990,
    currency: "BRL",
    paid_at: "2026-08-26T15:00:00.000Z",
    access_until: "2027-08-26T15:00:00.000Z",
  });
});

Deno.test("builds lifecycle synchronization only for the matching provider subscription", () => {
  const input = subscriptionSyncInput(parseStoredSubscription(stored), {
    id: "preapproval-test-1",
    status: "authorized",
    nextPaymentDate: "2026-09-25T13:01:48.000Z",
    transactionAmount: 19.9,
    currencyId: "BRL",
    dateCreated: "2026-08-25T12:48:47.000Z",
    lastModified: "2026-08-25T13:01:48.000Z",
  });
  assertEquals(input, {
    p_order_id: stored.order_id,
    p_provider_status: "authorized",
    p_next_payment_at: "2026-09-25T13:01:48.000Z",
    p_cancelled_at: null,
  });
});

Deno.test("rejects provider subscription amount divergence", () => {
  assertThrows(
    () => subscriptionSyncInput(parseStoredSubscription(stored), {
      id: "preapproval-test-1",
      status: "authorized",
      nextPaymentDate: null,
      transactionAmount: 29.9,
      currencyId: "BRL",
      dateCreated: null,
      lastModified: null,
    }),
    Error,
    "subscription_provider_mismatch",
  );
});

Deno.test("maps provider cancellation to a stable cancellation timestamp", () => {
  const input = subscriptionSyncInput(parseStoredSubscription(stored), {
    id: "preapproval-test-1",
    status: "cancelled",
    nextPaymentDate: null,
    transactionAmount: 19.9,
    currencyId: "BRL",
    dateCreated: "2026-08-25T12:48:47.000Z",
    lastModified: "2026-08-26T10:00:00.000Z",
  });
  assertEquals(input.p_cancelled_at, "2026-08-26T10:00:00.000Z");
  assertEquals(input.p_next_payment_at, null);
});

Deno.test("selects every active legacy renewal when cancelling an account", () => {
  assertEquals(
    selectCancellableSubscriptionOrders([
      {
        id: "54000000-0000-4000-8000-000000000001",
        provider_subscription_id: "preapproval-test-1",
        provider_subscription_status: "authorized",
        status: "approved",
        expected_amount_cents: 1990,
        currency: "BRL",
        access_until: "2026-10-01T12:00:37.000Z",
      },
      {
        id: "54000000-0000-4000-8000-000000000002",
        provider_subscription_id: "preapproval-test-2",
        provider_subscription_status: "authorized",
        status: "approved",
        expected_amount_cents: 1990,
        currency: "BRL",
        access_until: "2026-10-31T12:00:37.000Z",
      },
      {
        id: "54000000-0000-4000-8000-000000000003",
        provider_subscription_id: "preapproval-ended",
        provider_subscription_status: "authorized",
        status: "approved",
        expected_amount_cents: 1990,
        currency: "BRL",
        access_until: "2026-08-01T12:00:37.000Z",
      },
    ], "2026-08-25T15:00:00.000Z"),
    [
      {
        orderId: "54000000-0000-4000-8000-000000000001",
        subscriptionId: "preapproval-test-1",
        amountCents: 1990,
        currency: "BRL",
      },
      {
        orderId: "54000000-0000-4000-8000-000000000002",
        subscriptionId: "preapproval-test-2",
        amountCents: 1990,
        currency: "BRL",
      },
    ],
  );
});
