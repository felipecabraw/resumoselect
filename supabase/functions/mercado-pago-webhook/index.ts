import { createAdminClient } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import {
  cancelMonthlySubscriptionsAfterAnnualApproval,
  createAutomaticMonthlyCancellationDependencies,
  shouldCancelMonthlySubscriptionsAfterAnnual,
} from "../_shared/annual_subscription.ts";
import {
  amountInCents,
  fetchAuthorizedPayment,
  fetchOrder,
  fetchPayment,
  isWebhookSimulation,
  isUnsignedWebhookSimulation,
  mercadoPagoWebhookConfig,
  parseNotification,
  providerPaymentEnvironmentMatches,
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

    const simulationInput = {
      notificationId: String(notification.id),
      dataId: bodyDataId,
      queryType: url.searchParams.get("type"),
      notificationType: notification.type,
      liveMode: notification.live_mode,
      data: notification.data,
    };
    if (isUnsignedWebhookSimulation(simulationInput)) {
      return jsonResponse(request, {
        received: true,
        simulated: true,
        ignored: true,
        type: notification.type,
      });
    }

    await verifyWebhookSignature({
      xSignature: request.headers.get("x-signature"),
      xRequestId: request.headers.get("x-request-id"),
      dataId: queryDataId,
      secret: config.webhookSecret,
    });

    if (isWebhookSimulation(simulationInput)) {
      return jsonResponse(request, {
        received: true,
        simulated: true,
        ignored: true,
        type: notification.type,
      });
    }

    // Subscription lifecycle notifications are acknowledged after signature
    // validation, but they never grant access by themselves. Payment events
    // remain the canonical entitlement trigger.
    if (
      notification.type === "subscription_preapproval" ||
      notification.type === "subscription_preapproval_plan"
    ) {
      return jsonResponse(request, {
        received: true,
        ignored: true,
        type: notification.type,
      });
    }

    // The signed notification only identifies the resource. All commercial
    // decisions use the canonical payment fetched from Mercado Pago. An
    // authorized-payment event first resolves its invoice to a payment ID.
    const authorizedInvoice = notification.type ===
        "subscription_authorized_payment"
      ? await fetchAuthorizedPayment(bodyDataId, config.accessToken)
      : null;
    const payment = notification.type === "order"
      ? await fetchOrder(
        bodyDataId,
        config.accessToken,
        config.environment,
      )
      : await fetchPayment(
        authorizedInvoice?.paymentId ?? bodyDataId,
        config.accessToken,
      );
    const externalReference = payment.external_reference ??
      authorizedInvoice?.externalReference ?? null;
    if (!externalReference) {
      throw new Error("invalid_payment_notification");
    }

    const expectedLiveMode = config.environment === "production";
    const providerModeMatches = providerPaymentEnvironmentMatches(
      config.environment,
      payment.live_mode,
    );

    const admin = createAdminClient();
    const { data, error } = await admin
      .schema("commercial")
      .rpc("apply_mercado_pago_payment", {
        p_event_key: `${notification.live_mode ? "live" : "test"}:${
          notification.type
        }:${String(notification.id)}`,
        p_provider_payment_id: String(payment.id),
        p_external_reference: externalReference,
        p_action: notification.action,
        p_payment_status: payment.status,
        p_status_detail: payment.status_detail ?? null,
        // Test-account payments can report live_mode=true. Keep the raw value
        // only when it must fail the production guard; otherwise use the
        // configured environment as the trusted mode for entitlement checks.
        p_live_mode: providerModeMatches ? expectedLiveMode : payment.live_mode,
        p_amount_cents: amountInCents(payment.transaction_amount),
        p_currency: payment.currency_id,
        p_approved_at: payment.date_approved ?? null,
        p_provider_updated_at: payment.date_last_updated ?? null,
        p_payload_sha256: await sha256Hex(rawBody),
      });
    if (error) throw error;

    if (payment.status === "approved") {
      const { data: order, error: orderError } = await admin
        .schema("commercial")
        .from("payment_orders")
        .select("user_id,product_code,billing_mode")
        .eq("external_reference", externalReference)
        .maybeSingle();
      if (orderError) throw orderError;
      if (order && shouldCancelMonthlySubscriptionsAfterAnnual(
        order.product_code,
        order.billing_mode,
        payment.status,
      )) {
        const cancellation = await cancelMonthlySubscriptionsAfterAnnualApproval(
          order.user_id,
          createAutomaticMonthlyCancellationDependencies(
            admin,
            config.accessToken,
          ),
        );
        if (cancellation.failed > 0) {
          throw new Error("annual_subscription_cancellation_incomplete");
        }
      }
    }
    return jsonResponse(request, { received: true, result: data });
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_webhook_signature") {
      const signature = request.headers.get("x-signature") ?? "";
      console.warn("Mercado Pago webhook signature rejected", {
        hasRequestId: Boolean(request.headers.get("x-request-id")),
        requestIdLength: request.headers.get("x-request-id")?.length ?? 0,
        signatureParts: signature.split(",").map((part) => part.split("=")[0]?.trim()),
        xHeaders: [...request.headers.keys()]
          .filter((header) => header.startsWith("x-"))
          .sort(),
      });
    }
    return handledError(request, error);
  }
});
