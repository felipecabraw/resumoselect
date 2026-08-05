import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "jsr:@std/assert@1.0.14";
import {
  amountInCents,
  buildPreferenceBody,
  type CheckoutOrder,
  createPreference,
  fetchPayment,
  type MercadoPagoConfig,
  mercadoPagoConfig,
  parseNotification,
  verifyWebhookSignature,
} from "./mercado_pago.ts";

const order: CheckoutOrder = {
  order_id: "10000000-0000-4000-8000-000000000001",
  external_reference: "rs_10000000000040008000000000000001",
  product_code: "resumoselect_pro_30d",
  amount_cents: 1990,
  access_days: 30,
  currency: "BRL",
  environment: "test",
  status: "created",
};

const config: MercadoPagoConfig = {
  enabled: true,
  accessToken: "TEST-token",
  webhookSecret: "webhook-secret",
  environment: "test",
  returnBaseUrl: "https://resumoselect.example",
  notificationUrl:
    "https://project.supabase.co/functions/v1/mercado-pago-webhook",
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

Deno.test("annual preference offers up to twelve card installments", () => {
  const body = buildPreferenceBody({
    ...order,
    product_code: "resumoselect_pro_365d",
    amount_cents: 15990,
    access_days: 365,
  }, "buyer@example.com", config);
  assertEquals(body.payment_methods, {
    installments: 12,
    excluded_payment_types: [{ id: "bank_transfer" }, { id: "ticket" }],
  });
  assertEquals((body.items as Array<Record<string, unknown>>)[0].unit_price, 159.9);
});

Deno.test("preference contains redirect checkout only and no card data", () => {
  const body = buildPreferenceBody(order, "buyer@example.com", config);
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
    order,
    "buyer@example.com",
    config,
    (request, init) => {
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

Deno.test("parses only payment notifications", () => {
  assertEquals(
    parseNotification({
      id: 10,
      action: "payment.updated",
      type: "payment",
      live_mode: false,
      data: { id: "123456" },
    }).data.id,
    "123456",
  );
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
