import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "jsr:@std/assert@1.0.14";
import {
  amountInCents,
  buildPreferenceBody,
  buildSubscriptionPlanBody,
  buildSubscriptionBody,
  COMMERCIAL_PLANS,
  type CheckoutOrder,
  createPreference,
  createPayment,
  createSubscriptionPlan,
  createSubscription,
  cancelSubscription,
  fetchAuthorizedPayment,
  fetchOrder,
  fetchPayment,
  fetchSubscription,
  resumeSubscription,
  isWebhookSimulation,
  type MercadoPagoConfig,
  mercadoPagoConfig,
  monthlyCheckoutIntent,
  parseNotification,
  payerEmailForCheckout,
  providerPaymentEnvironmentMatches,
  normalizedPaymentStatus,
  providerSearchDate,
  searchOrdersByExternalReference,
  searchPaymentsByExternalReference,
  searchAuthorizedPayments,
  verifyWebhookSignature,
} from "./mercado_pago.ts";

const order: CheckoutOrder = {
  order_id: "10000000-0000-4000-8000-000000000001",
  external_reference: "rs_10000000000040008000000000000001",
  product_code: "resumoselect_pro_30d",
  amount_cents: 1990,
  access_days: 30,
  billing_mode: "recurring",
  currency: "BRL",
  environment: "test",
  status: "created",
};

const config: MercadoPagoConfig = {
  enabled: true,
  accessToken: "TEST-token",
  publicKey: "TEST-public-key-1234567890",
  webhookSecret: "webhook-secret",
  environment: "test",
  monthlyPlanId: "monthly-plan-1",
  returnBaseUrl: "https://resumoselect.example",
  notificationUrl:
    "https://project.supabase.co/functions/v1/mercado-pago-webhook",
  testPayerEmail: "buyer@testuser.com",
};

Deno.test("payment adapter is disabled without secrets by default", () => {
  const previous = Deno.env.get("MERCADO_PAGO_ENABLED");
  try {
    Deno.env.delete("MERCADO_PAGO_ENABLED");
    const result = mercadoPagoConfig();
    assertEquals(result.enabled, false);
    assertEquals(result.accessToken, "");
  } finally {
    if (previous === undefined) Deno.env.delete("MERCADO_PAGO_ENABLED");
    else Deno.env.set("MERCADO_PAGO_ENABLED", previous);
  }
});

Deno.test("commercial catalog distinguishes recurring monthly from annual one-time", () => {
  assertEquals(COMMERCIAL_PLANS.monthly, {
    productCode: "resumoselect_pro_30d",
    amountCents: 1990,
    accessDays: 30,
    billingMode: "recurring",
    installments: 1,
    title: "ResumoSelect Pro - mensal",
  });
  assertEquals(COMMERCIAL_PLANS.annual, {
    productCode: "resumoselect_pro_365d",
    amountCents: 15990,
    accessDays: 365,
    billingMode: "one_time",
    installments: 12,
    title: "ResumoSelect Pro - 12 meses",
  });
});

Deno.test("uses the Mercado Pago test buyer email only in test mode", () => {
  assertEquals(
    payerEmailForCheckout(config, "app-user@example.com"),
    "buyer@testuser.com",
  );
  assertEquals(
    payerEmailForCheckout({ ...config, environment: "production", testPayerEmail: "" }, "app-user@example.com"),
    "app-user@example.com",
  );
});

Deno.test("requires a configured test buyer email for test checkout", () => {
  assertThrows(
    () => payerEmailForCheckout({ ...config, testPayerEmail: "" }, "app-user@example.com"),
    Error,
    "mercado_pago_test_payer_email_not_configured",
  );
});

Deno.test("annual preference offers up to twelve card installments", () => {
  const body = buildPreferenceBody({
    ...order,
    product_code: "resumoselect_pro_365d",
    amount_cents: 15990,
    access_days: 365,
    billing_mode: "one_time",
  }, "buyer@example.com", config);
  assertEquals(body.payment_methods, {
    installments: 12,
    excluded_payment_types: [{ id: "bank_transfer" }, { id: "ticket" }],
  });
  assertEquals((body.items as Array<Record<string, unknown>>)[0].unit_price, 159.9);
  assertEquals("payer" in body, false);
});

Deno.test("monthly subscription body enables recurring card billing", () => {
  const body = buildSubscriptionBody(
    order,
    "buyer@example.com",
    config,
    "card-token-1234567890abcdef",
  );
  assertEquals(body, {
    preapproval_plan_id: "monthly-plan-1",
    reason: "ResumoSelect Pro - mensal",
    external_reference: order.external_reference,
    payer_email: "buyer@example.com",
    card_token_id: "card-token-1234567890abcdef",
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      transaction_amount: 19.9,
      currency_id: "BRL",
    },
    notification_url: config.notificationUrl,
    back_url: `${config.returnBaseUrl}/pagamento/sucesso`,
    status: "authorized",
  });
});

Deno.test("monthly plan body defines the recurring catalog item", () => {
  assertEquals(buildSubscriptionPlanBody(config), {
    reason: "ResumoSelect Pro - mensal",
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      transaction_amount: 19.9,
      currency_id: "BRL",
    },
    payment_methods_allowed: {
      payment_types: [{ id: "credit_card" }],
      payment_methods: [],
    },
    back_url: `${config.returnBaseUrl}/pagamento/sucesso`,
  });
});

Deno.test("monthly plan creation uses the Mercado Pago plan endpoint", async () => {
  let requestedUrl = "";
  let scope = "";
  const result = await createSubscriptionPlan(
    config,
    async (request, init) => {
      requestedUrl = String(request);
      scope = new Headers(init?.headers).get("x-scope") ?? "";
      return Response.json({ id: "monthly-plan-1" }, { status: 201 });
    },
  );

  assertEquals(requestedUrl, "https://api.mercadopago.com/preapproval_plan");
  assertEquals(scope, "stage");
  assertEquals(result, { id: "monthly-plan-1" });
});

Deno.test("monthly subscription requires a configured Mercado Pago plan", () => {
  const body = buildSubscriptionBody(order, "buyer@example.com", {
    ...config,
    monthlyPlanId: "",
  }, "card-token-1234567890abcdef");
  assertEquals("preapproval_plan_id" in body, false);
  assertEquals(body.status, "authorized");
});

Deno.test("monthly subscription rejects a missing card token", () => {
  assertThrows(
    () => buildSubscriptionBody(order, "buyer@example.com", config, ""),
    Error,
    "invalid_card_token",
  );
});

Deno.test("monthly checkout intent exposes only public configuration", () => {
  assertEquals(monthlyCheckoutIntent(order, config), {
    order_id: order.order_id,
    checkout_type: "card",
    public_key: "TEST-public-key-1234567890",
    environment: "test",
    payer_email: "buyer@testuser.com",
    status: "card_required",
  });
});

Deno.test("monthly checkout intent does not expose a payer email in production", () => {
  assertEquals(monthlyCheckoutIntent(order, {
    ...config,
    environment: "production",
    testPayerEmail: "",
  }), {
    order_id: order.order_id,
    checkout_type: "card",
    public_key: "TEST-public-key-1234567890",
    environment: "production",
    status: "card_required",
  });
});

Deno.test("monthly checkout intent requires a configured public key", () => {
  assertThrows(
    () => monthlyCheckoutIntent(order, { ...config, publicKey: "" }),
    Error,
    "mercado_pago_public_key_not_configured",
  );
});

Deno.test("preference contains redirect checkout only and no card data", () => {
  const body = buildPreferenceBody({
    ...order,
    product_code: "resumoselect_pro_365d",
    amount_cents: 15990,
    access_days: 365,
    billing_mode: "one_time",
  }, "buyer@example.com", config);
  assertEquals(body.external_reference, order.external_reference);
  assertEquals(body.notification_url, config.notificationUrl);
  assertEquals(body.auto_return, "approved");
  assertEquals("card" in body, false);
  assertEquals("token" in body, false);
});

Deno.test("preference creation uses the sandbox redirect in test mode", async () => {
  let requestedUrl = "";
  let authorization = "";
  const result = await createPreference(
    {
      ...order,
      product_code: "resumoselect_pro_365d",
      amount_cents: 15990,
      access_days: 365,
      billing_mode: "one_time",
    },
    "buyer@example.com",
    config,
    (request: URL | RequestInfo, init?: RequestInit) => {
      requestedUrl = String(request);
      authorization = new Headers(init?.headers).get("authorization") ?? "";
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "pref-1",
            init_point: "https://www.mercadopago.com/checkout",
            sandbox_init_point: "https://sandbox.mercadopago.com/checkout",
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      );
    },
  );

  assertEquals(
    requestedUrl,
    "https://api.mercadopago.com/checkout/preferences",
  );
  assertEquals(authorization, "Bearer TEST-token");
  assertEquals(result, {
    id: "pref-1",
    checkoutUrl: "https://sandbox.mercadopago.com/checkout",
  });
});

Deno.test("preference creation rejects the recurring monthly plan", async () => {
  await assertRejects(
    () => createPreference(order, "buyer@example.com", config),
    Error,
    "invalid_commercial_plan",
  );
});

Deno.test("provider failures retain a bounded diagnostic detail", async () => {
  await assertRejects(
    () => createPreference({
      ...order,
      product_code: "resumoselect_pro_365d",
      amount_cents: 15990,
      access_days: 365,
      billing_mode: "one_time",
    }, "buyer@example.com", config, () => Promise.resolve(
      Response.json({
        error: "invalid_payer",
        message: "payer email invalid",
      }, { status: 403 }),
    )),
    Error,
    "mercado_pago_preference_failed:403:invalid_payer payer email invalid",
  );
});

Deno.test("subscription creation uses the Mercado Pago preapproval endpoint", async () => {
  let requestedUrl = "";
  let scope = "";
  let idempotencyKey = "";
  let requestBody = "";
  const result = await createSubscription(
    order,
    "buyer@example.com",
    config,
    "card-token-1234567890abcdef",
    async (request, init) => {
      requestedUrl = String(request);
      scope = new Headers(init?.headers).get("x-scope") ?? "";
      idempotencyKey = new Headers(init?.headers).get("x-idempotency-key") ?? "";
      requestBody = String(init?.body);
      return Response.json({
        id: "preapproval-1",
        status: "authorized",
      }, { status: 201 });
    },
  );

  assertEquals(requestedUrl, "https://api.mercadopago.com/preapproval");
  assertEquals(scope, "stage");
  assertEquals(idempotencyKey, order.order_id);
  assertEquals(
    (JSON.parse(requestBody) as Record<string, unknown>).status,
    "authorized",
  );
  assertEquals(result, {
    id: "preapproval-1",
    status: "authorized",
  });
});

Deno.test("sends stage scope for APP_USR test credentials", async () => {
  let scope = "missing";
  await createSubscription(
    order,
    "buyer@example.com",
    { ...config, accessToken: "APP_USR-test-token" },
    "card-token-1234567890abcdef",
    async (_request, init) => {
      scope = new Headers(init?.headers).get("x-scope") ?? "";
      return Response.json({
        id: "preapproval-app-usr",
        status: "authorized",
      }, { status: 201 });
    },
  );
  assertEquals(scope, "stage");
});

Deno.test("disabled adapter makes no provider request", async () => {
  let called = false;
  await assertRejects(
    () =>
      createPreference(
        order,
        "buyer@example.com",
        { ...config, enabled: false },
        () => {
          called = true;
          return Promise.resolve(new Response());
        },
      ),
    Error,
    "payments_disabled",
  );
  assertEquals(called, false);
});

async function signature(
  dataId: string,
  requestId: string,
  timestamp: string,
  secret: string,
): Promise<string> {
  const manifest =
    `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)),
  );
  const hash = [...digest]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `ts=${timestamp},v1=${hash}`;
}

async function rawSignature(
  dataId: string,
  requestId: string,
  timestamp: string,
  secret: string,
): Promise<string> {
  const manifest =
    `id:${dataId};request-id:${requestId};ts:${timestamp};`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)),
  );
  const hash = [...digest]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `ts=${timestamp},v1=${hash}`;
}

Deno.test("validates Mercado Pago HMAC and rejects tampering", async () => {
  const xSignature = await signature(
    "123456",
    "request-1",
    "1704908010",
    "webhook-secret",
  );
  await verifyWebhookSignature({
    xSignature,
    xRequestId: "request-1",
    dataId: "123456",
    secret: "webhook-secret",
  });
  await assertRejects(
    () =>
      verifyWebhookSignature({
        xSignature,
        xRequestId: "request-tampered",
        dataId: "123456",
        secret: "webhook-secret",
      }),
    Error,
    "invalid_webhook_signature",
  );
});

Deno.test("accepts the provider's raw uppercase order id in the HMAC manifest", async () => {
  const dataId = "ORD01JQ4S4KY8HWQ6NA5PXB65B3D3";
  const xSignature = await rawSignature(
    dataId,
    "request-1",
    "1704908010",
    "webhook-secret",
  );
  await verifyWebhookSignature({
    xSignature,
    xRequestId: "request-1",
    dataId,
    secret: "webhook-secret",
  });
});

Deno.test("parses payment and subscription notifications", () => {
  for (const type of [
    "payment",
    "order",
    "subscription_preapproval",
    "subscription_authorized_payment",
    "subscription_preapproval_plan",
  ]) {
    assertEquals(
      parseNotification({
        id: 10,
        action: `${type}.updated`,
        type,
        live_mode: false,
        data: { id: "123456" },
      }).type,
      type,
    );
  }
  assertThrows(
    () =>
      parseNotification({
        id: 10,
        action: "merchant_order.updated",
        type: "merchant_order",
        live_mode: false,
        data: { id: "123456" },
      }),
    Error,
    "invalid_payment_notification",
  );
});

Deno.test("fetches the payment id from an authorized subscription invoice", async () => {
  const invoice = await fetchAuthorizedPayment(
    "6114264375",
    "TEST-token",
    (request: URL | RequestInfo, init?: RequestInit) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/authorized_payments/6114264375",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(
        Response.json({
          id: 6114264375,
          status: "scheduled",
          payment: { id: 19951521071, status: "approved" },
        }),
      );
    },
  );
  assertEquals(invoice, {
    id: "6114264375",
    paymentId: "19951521071",
    externalReference: null,
  });
});

Deno.test("searches authorized invoices for a subscription", async () => {
  const invoices = await searchAuthorizedPayments(
    "preapproval-1",
    "TEST-token",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/authorized_payments/search?preapproval_id=preapproval-1",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(Response.json({
        results: [{
          id: 6114264375,
          external_reference: order.external_reference,
          transaction_amount: "19.90",
          currency_id: "BRL",
          last_modified: "2026-07-30T12:00:00Z",
          payment: { id: 19951521071, status: "approved" },
        }],
      }));
    },
  );
  assertEquals(invoices, [{
    id: "6114264375",
    externalReference: order.external_reference,
    transactionAmount: 19.9,
    currencyId: "BRL",
    paymentId: "19951521071",
    paymentStatus: "approved",
    providerUpdatedAt: "2026-07-30T12:00:00Z",
  }]);
});

Deno.test("searches Checkout Pro payments by external reference", async () => {
  const paymentIds = await searchPaymentsByExternalReference(
    order.external_reference,
    "TEST-token",
    "2026-08-23T00:00:00.000Z",
    "2026-08-24T00:00:00.000Z",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/v1/payments/search?sort=date_created&criteria=desc&external_reference=rs_10000000000040008000000000000001&range=date_created&begin_date=2026-08-23T00%3A00%3A00.000Z&end_date=2026-08-24T00%3A00%3A00.000Z",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(Response.json({
        results: [{ id: 174431466411, status: "approved" }],
      }));
    },
  );
  assertEquals(paymentIds, ["174431466411"]);
});

Deno.test("searches Checkout API orders by external reference", async () => {
  const orderIds = await searchOrdersByExternalReference(
    order.external_reference,
    "TEST-token",
    "2026-08-23T00:00:00.000Z",
    "2026-08-24T00:00:00.000Z",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/v1/orders?begin_date=2026-08-23T00%3A00%3A00.000Z&end_date=2026-08-24T00%3A00%3A00.000Z&external_reference=rs_10000000000040008000000000000001&page=1&page_size=20&sort_by=created_date&sort_order=desc&type=online",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(Response.json({
        data: [{ id: "ORD01JS2V6CM8KJ0EC4H502TGK1WP" }],
      }));
    },
  );
  assertEquals(orderIds, ["ORD01JS2V6CM8KJ0EC4H502TGK1WP"]);
});

Deno.test("normalizes Supabase payment timestamps for Mercado Pago search", () => {
  assertEquals(
    providerSearchDate("2026-08-23 19:13:17.424754+00"),
    "2026-08-23T19:13:17.424Z",
  );
});

Deno.test("fetches canonical payment details after notification", async () => {
  const payment = await fetchPayment(
    "123456",
    "TEST-token",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/v1/payments/123456",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(
        Response.json({
          id: 123456,
          status: "approved",
          status_detail: "accredited",
          external_reference: order.external_reference,
          transaction_amount: 19.9,
          currency_id: "BRL",
          live_mode: false,
          date_approved: "2026-07-30T12:00:00Z",
          date_last_updated: "2026-07-30T12:00:00Z",
        }),
      );
    },
  );
  assertEquals(payment.status, "approved");
  assertEquals(amountInCents(payment.transaction_amount), 1990);
});

Deno.test("normalizes Mercado Pago string transaction amounts", async () => {
  const payment = await fetchPayment(
    "654321",
    "TEST-token",
    () => Promise.resolve(
      Response.json({
        id: 654321,
        status: "approved",
        transaction_amount: "19.90",
        currency_id: "BRL",
        live_mode: false,
      }),
    ),
  );
  assertEquals(payment.transaction_amount, 19.9);
  assertEquals(amountInCents(payment.transaction_amount), 1990);
});

Deno.test("fetches the canonical order payment after an order notification", async () => {
  const payment = await fetchOrder(
    "ORD01JS2V6CM8KJ0EC4H502TGK1WP",
    "TEST-token",
    "test",
    "BRL",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/v1/orders/ORD01JS2V6CM8KJ0EC4H502TGK1WP",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(Response.json({
        id: "ORD01JS2V6CM8KJ0EC4H502TGK1WP",
        status: "processed",
        external_reference: order.external_reference,
        status_detail: "accredited",
        total_amount: "159.90",
        last_updated_date: "2026-08-26T12:00:00Z",
        transactions: {
          payments: [{
            id: "PAY01JS2V6CM8KJ0EC4H504R7YE34",
            amount: "159.90",
            status: "processed",
            status_detail: "accredited",
          }],
        },
      }));
    },
  );
  assertEquals(payment.id, "PAY01JS2V6CM8KJ0EC4H504R7YE34");
  assertEquals(payment.status, "approved");
  assertEquals(payment.transaction_amount, 159.9);
  assertEquals(payment.live_mode, false);
});

Deno.test("recognizes the Mercado Pago webhook simulator without confusing real events", () => {
  assertEquals(
    isWebhookSimulation({
      notificationId: "123456",
      dataId: "174431466411",
      queryType: null,
      notificationType: "payment",
      liveMode: false,
    }),
    true,
  );
  assertEquals(
    isWebhookSimulation({
      notificationId: "12345",
      dataId: "999999999",
      queryType: "payment",
      notificationType: "payment",
      liveMode: false,
    }),
    false,
  );
  assertEquals(
    isWebhookSimulation({
      notificationId: "123456",
      dataId: "123456",
      queryType: "payment",
      notificationType: "payment",
      liveMode: true,
    }),
    true,
  );
});

Deno.test("accepts test-account payments when Mercado Pago reports live mode", () => {
  assertEquals(providerPaymentEnvironmentMatches("test", true), true);
  assertEquals(providerPaymentEnvironmentMatches("test", false), true);
  assertEquals(providerPaymentEnvironmentMatches("production", true), true);
  assertEquals(providerPaymentEnvironmentMatches("production", false), false);
});

Deno.test("fetches the canonical recurring subscription lifecycle", async () => {
  const subscription = await fetchSubscription(
    "preapproval-1",
    "TEST-token",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/preapproval/preapproval-1",
      );
      assertEquals(
        new Headers(init?.headers).get("authorization"),
        "Bearer TEST-token",
      );
      return Promise.resolve(Response.json({
        id: "preapproval-1",
        status: "authorized",
        next_payment_date: "2026-09-25T13:01:48.000Z",
        date_created: "2026-08-25T12:48:47.000Z",
        last_modified: "2026-08-25T13:01:48.000Z",
        auto_recurring: {
          frequency: 1,
          frequency_type: "months",
          transaction_amount: 19.9,
          currency_id: "BRL",
        },
      }));
    },
  );

  assertEquals(subscription, {
    id: "preapproval-1",
    status: "authorized",
    nextPaymentDate: "2026-09-25T13:01:48.000Z",
    transactionAmount: 19.9,
    currencyId: "BRL",
    dateCreated: "2026-08-25T12:48:47.000Z",
    lastModified: "2026-08-25T13:01:48.000Z",
  });
});

Deno.test("pauses only the requested recurring subscription", async () => {
  const subscription = await cancelSubscription(
    "preapproval-1",
    "TEST-token",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/preapproval/preapproval-1",
      );
      assertEquals(init?.method, "PUT");
      assertEquals(JSON.parse(String(init?.body)), { status: "paused" });
      return Promise.resolve(Response.json({
        id: "preapproval-1",
        status: "paused",
        next_payment_date: null,
        date_created: "2026-08-25T12:48:47.000Z",
        last_modified: "2026-08-26T10:00:00.000Z",
        auto_recurring: {
          transaction_amount: 19.9,
          currency_id: "BRL",
        },
      }));
    },
  );

  assertEquals(subscription.status, "paused");
  assertEquals(subscription.nextPaymentDate, null);
});

Deno.test("fills omitted cancellation response fields from the canonical subscription", async () => {
  const subscription = await cancelSubscription(
    "preapproval-1",
    "TEST-token",
    (_request, init) => {
      assertEquals(init?.method, "PUT");
      return Promise.resolve(Response.json({
        id: "preapproval-1",
        status: "paused",
      }));
    },
    {
      id: "preapproval-1",
      status: "authorized",
      nextPaymentDate: "2026-09-25T13:01:48.000Z",
      transactionAmount: 19.9,
      currencyId: "BRL",
      dateCreated: "2026-08-25T12:48:47.000Z",
      lastModified: "2026-08-25T13:01:48.000Z",
    },
  );
  assertEquals(subscription, {
    id: "preapproval-1",
    status: "paused",
    nextPaymentDate: null,
    transactionAmount: 19.9,
    currencyId: "BRL",
    dateCreated: "2026-08-25T12:48:47.000Z",
    lastModified: "2026-08-25T13:01:48.000Z",
  });
});

Deno.test("reactivates a paused recurring subscription", async () => {
  const subscription = await resumeSubscription(
    "preapproval-1",
    "TEST-token",
    (request, init) => {
      assertEquals(
        String(request),
        "https://api.mercadopago.com/preapproval/preapproval-1",
      );
      assertEquals(init?.method, "PUT");
      assertEquals(JSON.parse(String(init?.body)), { status: "authorized" });
      return Promise.resolve(Response.json({
        id: "preapproval-1",
        status: "authorized",
        next_payment_date: "2026-09-25T13:01:48.000Z",
        date_created: "2026-08-25T12:48:47.000Z",
        last_modified: "2026-08-26T10:30:00.000Z",
        auto_recurring: {
          transaction_amount: 19.9,
          currency_id: "BRL",
        },
      }));
    },
  );
  assertEquals(subscription.status, "authorized");
  assertEquals(subscription.nextPaymentDate, "2026-09-25T13:01:48.000Z");
});

Deno.test("creates a one-time annual payment from the web checkout", async () => {
  const annualOrder = {
    ...order,
    product_code: "resumoselect_pro_365d",
    amount_cents: 15990,
    access_days: 365,
    billing_mode: "one_time" as const,
  };
  const payment = await createPayment(
    annualOrder,
    {
      token: "card-token-1234567890abcdef",
      paymentMethodId: "master",
      issuerId: "123",
      installments: 12,
      identificationType: "CPF",
      identificationNumber: "12345678909",
      payerEmail: "buyer@testuser.com",
    },
    config,
    (request, init) => {
      assertEquals(String(request), "https://api.mercadopago.com/v1/orders");
      assertEquals(new Headers(init?.headers).get("authorization"), "Bearer TEST-token");
      assertEquals(new Headers(init?.headers).get("x-scope"), null);
      assertEquals(new Headers(init?.headers).get("x-idempotency-key"), annualOrder.order_id);
      assertEquals(JSON.parse(String(init?.body)), {
        type: "online",
        processing_mode: "automatic",
        total_amount: "159.90",
        external_reference: annualOrder.external_reference,
        payer: {
          email: "buyer@testuser.com",
          identification: { type: "CPF", number: "12345678909" },
        },
        transactions: {
          payments: [{
            amount: "159.90",
            payment_method: {
              id: "master",
              type: "credit_card",
              token: "card-token-1234567890abcdef",
              installments: 12,
            },
          }],
        },
      });
      return Promise.resolve(Response.json({
        id: "ORD01JS2V6CM8KJ0EC4H502TGK1WP",
        status: "processed",
        status_detail: "accredited",
        external_reference: annualOrder.external_reference,
        total_amount: "159.90",
        last_updated_date: "2026-08-26T12:00:00Z",
        transactions: {
          payments: [{
            id: "PAY01JS2V6CM8KJ0EC4H504R7YE34",
            amount: "159.90",
            status: "processed",
            status_detail: "accredited",
          }],
        },
      }, { status: 201 }));
    },
  );
  assertEquals(payment.id, "PAY01JS2V6CM8KJ0EC4H504R7YE34");
  assertEquals(payment.status, "approved");
  assertEquals(payment.transaction_amount, 159.9);
  assertEquals(payment.currency_id, "BRL");
  assertEquals(payment.live_mode, false);
});

Deno.test("classifies a provider 402 as a rejected annual payment", async () => {
  const annualOrder = {
    ...order,
    product_code: "resumoselect_pro_365d",
    amount_cents: 15990,
    access_days: 365,
    billing_mode: "one_time" as const,
  };
  await assertRejects(
    () => createPayment(
      annualOrder,
      {
        token: "card-token-1234567890abcdef",
        paymentMethodId: "master",
        issuerId: null,
        installments: 1,
        identificationType: "CPF",
        identificationNumber: "12345678909",
        payerEmail: "buyer@testuser.com",
      },
      config,
      () => Promise.resolve(Response.json({
        status: 402,
        message: "payment rejected",
      }, { status: 402 })),
    ),
    Error,
    "mercado_pago_payment_rejected",
  );
});

Deno.test("normalizes provider in-process payments to the commercial pending state", () => {
  assertEquals(normalizedPaymentStatus("in_process"), "pending");
  assertEquals(normalizedPaymentStatus("processing"), "pending");
  assertEquals(normalizedPaymentStatus("processed"), "approved");
  assertEquals(normalizedPaymentStatus("approved"), "approved");
});

Deno.test("treats repeated cancellation as an idempotent success", async () => {
  let requests = 0;
  const subscription = await cancelSubscription(
    "preapproval-1",
    "TEST-token",
    (request, init) => {
      requests += 1;
      assertEquals(String(request).endsWith("/preapproval-1"), true);
      assertEquals(init?.method, "PUT");
      return Promise.resolve(Response.json({
        id: "preapproval-1",
        status: "paused",
        next_payment_date: null,
        date_created: "2026-08-25T12:48:47.000Z",
        last_modified: "2026-08-26T10:00:00.000Z",
        auto_recurring: {
          transaction_amount: 19.9,
          currency_id: "BRL",
        },
      }));
    },
  );

  assertEquals(requests, 1);
  assertEquals(subscription.status, "paused");
});

Deno.test("rejects malformed recurring subscription provider responses", async () => {
  await assertRejects(
    () => fetchSubscription(
      "preapproval-1",
      "TEST-token",
      () => Promise.resolve(Response.json({
        id: "another-subscription",
        status: "authorized",
      })),
    ),
    Error,
    "mercado_pago_invalid_subscription",
  );
});
