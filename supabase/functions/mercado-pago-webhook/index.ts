import { createAdminClient } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import {
  amountInCents,
  fetchPayment,
  mercadoPagoWebhookConfig,
  parseNotification,
  sha256Hex,
  verifyWebhookSignature,
} from "../_shared/mercado_pago.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    // Webhook processing deliberately does not depend on the creation switch:
    // an already-created payment must remain recoverable if checkout creation
    // is disabled while the buyer is completing the hosted flow.
    const config = mercadoPagoWebhookConfig();

    const rawBody = await request.text();
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      throw new Error("invalid_payment_notification");
    }
    const notification = parseNotification(parsedBody);
    const url = new URL(request.url);
    const queryDataId = url.searchParams.get("data.id") ??
      url.searchParams.get("data_id");
    const bodyDataId = String(notification.data.id);
    if (queryDataId !== bodyDataId) {
      throw new Error("invalid_payment_notification");
    }

    await verifyWebhookSignature({
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: queryDataId,
      secret: config.webhookSecret,
    });

    // The signed notification only identifies the resource. All commercial
    // decisions use the canonical payment fetched from Mercado Pago.
    const payment = await fetchPayment(bodyDataId, config.accessToken);
    if (!payment.external_reference) {
      throw new Error("invalid_payment_notification");
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .schema("commercial")
      .rpc("apply_mercado_pago_payment", {
        p_event_key: `${notification.live_mode ? "live" : "test"}:${
          String(notification.id)
        }`,
        p_provider_payment_id: String(payment.id),
        p_external_reference: payment.external_reference,
        p_action: notification.action,
        p_payment_status: payment.status,
        p_status_detail: payment.status_detail ?? null,
        p_live_mode: payment.live_mode,
        p_amount_cents: amountInCents(payment.transaction_amount),
        p_currency: payment.currency_id,
        p_approved_at: payment.date_approved ?? null,
        p_provider_updated_at: payment.date_last_updated ?? null,
        p_payload_sha256: await sha256Hex(rawBody),
      });
    if (error) throw error;
    return jsonResponse(request, { received: true, result: data });
  } catch (error) {
    return handledError(request, error);
  }
});
