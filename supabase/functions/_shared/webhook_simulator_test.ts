import {
  isUnsignedWebhookSimulation,
  isWebhookSimulation,
  parseNotification,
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
