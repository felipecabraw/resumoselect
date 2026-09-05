import {
  isUnsignedWebhookSimulation,
  isWebhookSimulation,
  parseNotification,
  shouldReconcileCheckoutOrder,
} from "./mercado_pago.ts";

Deno.test("accepts the official Order simulator envelope without a top-level id", () => {
  const notification = parseNotification({
    action: "order.processed",
    api_version: "v1",
    application_id: "2721431336818936",
    data: {
      external_reference: "ext_ref_1234",
      id: "ORDTST01M1PPYSM7766PG4TCNKN3YFT5",
      status: "processed",
      status_detail: "accredited",
      total_paid_amount: 100000,
      transactions: {
        payments: [{
          amount: 100000,
          id: "PAY01K7S9596QBWZRTY02NF",
          status: "processed",
        }],
      },
      type: "point",
      version: 3,
    },
    date_created: "2021-11-01T02:02:02-04:00",
    live_mode: true,
    type: "order",
    user_id: 45265292,
  });

  if (String(notification.id) !== "123456") {
    throw new Error(`unexpected simulator id: ${String(notification.id)}`);
  }
  if (!isWebhookSimulation({
    notificationId: String(notification.id),
    dataId: String(notification.data.id),
    queryType: "order",
    notificationType: notification.type,
    liveMode: notification.live_mode,
  })) {
    throw new Error("official simulator envelope must be ignored safely");
  }
  if (!isUnsignedWebhookSimulation({
    notificationId: "missing",
    dataId: String(notification.data.id),
    notificationType: notification.type,
    queryType: "order",
    data: notification.data,
  })) {
    throw new Error("official simulator resource should not require HMAC delivery");
  }
});

Deno.test("accepts a signed real Order refund without a top-level notification id", () => {
  const notification = parseNotification({
    action: "order.refunded",
    api_version: "v1",
    application_id: "6391335570475082",
    data: {
      currency_id: "BRL",
      external_reference: "rs_01a06d6c3a3270b88f5993406421869f",
      id: "ORDTST01M1PPYSM7766PG4TCNKN3YFT5",
      status: "refunded",
      status_detail: "refunded",
      total_amount: "159.90",
      total_paid_amount: "159.90",
      transactions: {
        payments: [{
          amount: "159.90",
          id: "PAY01M1PPYSMPQZ17HYXCFHWX9MTT",
          paid_amount: "159.90",
          payment_method: { id: "master", installments: 1, type: "credit_card" },
          reference: { id: "000fb7wc0s" },
          refunded_amount: "159.90",
          status: "refunded",
          status_detail: "refunded",
        }],
        refunds: [{
          amount: "159.90",
          status: "processed",
          status_detail: "",
          transaction_id: "PAY01M1PPYSMPQZ17HYXCFHWX9MTT",
        }],
      },
      type: "online",
      version: 2,
    },
    date_created: "2026-09-04T18:24:24.666300517Z",
    live_mode: false,
    type: "order",
    user_id: "3593597276",
  });

  if (
    String(notification.id) !==
      "order:ORDTST01M1PPYSM7766PG4TCNKN3YFT5:order.refunded:2026-09-04T18:24:24.666300517Z"
  ) {
    throw new Error(`unexpected real order event id: ${String(notification.id)}`);
  }
  if (isUnsignedWebhookSimulation({
    notificationId: String(notification.id),
    dataId: String(notification.data.id),
    notificationType: notification.type,
    queryType: "order",
    data: notification.data,
  })) {
    throw new Error("a real order refund must require HMAC delivery");
  }
});

Deno.test("accepts a signed real Order update with only its resource id", () => {
  const notification = parseNotification({
    action: "order.processed",
    api_version: "v1",
    data: { id: "ORDTST01M1QFGME89TAEH0GEPFTBHWZ7" },
    date_created: "2026-09-05T00:29:27.000Z",
    live_mode: false,
    type: "order",
  });

  if (
    String(notification.id) !==
      "order:ORDTST01M1QFGME89TAEH0GEPFTBHWZ7:order.processed:2026-09-05T00:29:27.000Z"
  ) {
    throw new Error(`unexpected compact order event id: ${String(notification.id)}`);
  }
});

Deno.test("reconciles a previously approved one-time checkout", () => {
  if (!shouldReconcileCheckoutOrder("approved", "one_time")) {
    throw new Error("approved one-time orders must be reconciled");
  }
});

Deno.test("does not repeatedly reconcile an approved recurring checkout", () => {
  if (shouldReconcileCheckoutOrder("approved", "recurring")) {
    throw new Error("approved recurring orders have their own lifecycle reconciliation");
  }
});

Deno.test("accepts the official subscription simulator envelope without live_mode", () => {
  const notification = parseNotification({
    action: "updated",
    application_id: "2721431336818936",
    data: { id: "6114264375" },
    date: "2021-11-01T02:02:02Z",
    entity: "preapproval",
    id: "123456",
    type: "subscription_preapproval",
    version: 8,
  });

  if (notification.live_mode !== false || notification.type !== "subscription_preapproval") {
    throw new Error("subscription simulator should normalize to a safe test envelope");
  }
  if (!isUnsignedWebhookSimulation({
    notificationId: String(notification.id),
    dataId: String(notification.data.id),
    notificationType: notification.type,
    queryType: "subscription_preapproval",
    data: notification.data,
  })) {
    throw new Error("subscription simulator should be ignored without HMAC delivery");
  }
});
