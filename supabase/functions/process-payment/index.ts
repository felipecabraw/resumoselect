import {
  createAdminClient,
  createRequestClient,
  requireUser,
} from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseWebPaymentInput } from "../_shared/input.ts";
import {
  shouldCancelMonthlySubscriptionsAfterAnnual,
  tryCancelMonthlySubscriptionsAfterAnnualApproval,
} from "../_shared/annual_subscription.ts";
import {
  amountInCents,
  createPayment,
  COMMERCIAL_PLANS,
  type CheckoutOrder,
  mercadoPagoConfig,
  normalizedPaymentStatus,
  payerEmailForCheckout,
  providerPaymentEnvironmentMatches,
  sha256Hex,
} from "../_shared/mercado_pago.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const config = mercadoPagoConfig();
    if (!config.enabled) throw new Error("payments_disabled");
    const requestClient = createRequestClient(request);
    const user = await requireUser(request, requestClient);
    if (!user.email) throw new Error("email_confirmation_required");
    const input = parseWebPaymentInput(await request.json());
    const admin = createAdminClient();
    const plan = COMMERCIAL_PLANS.annual;
    const { data: orderData, error: orderError } = await admin
      .schema("commercial")
      .rpc("create_checkout_order", {
        p_user_id: user.id,
        p_order_id: input.requestId,
        p_product_code: plan.productCode,
        p_expected_amount_cents: plan.amountCents,
        p_access_days: plan.accessDays,
        p_environment: config.environment,
    });
    if (orderError) throw orderError;
    const order = orderData as CheckoutOrder;
    try {
      if (
        order.product_code !== plan.productCode ||
        order.amount_cents !== plan.amountCents ||
        order.billing_mode !== "one_time" ||
        order.environment !== config.environment
      ) throw new Error("invalid_commercial_plan");

      const payment = await createPayment(order, {
        ...input,
        // The provider test buyer email is independent from the authenticated
        // ResumeSelect account. The internal order remains the account link.
        payerEmail: payerEmailForCheckout(config, user.email),
      }, config);
      const paymentStatus = normalizedPaymentStatus(payment.status);
      const expectedLiveMode = config.environment === "production";
      if (
        !providerPaymentEnvironmentMatches(config.environment, payment.live_mode) ||
        amountInCents(payment.transaction_amount) !== order.amount_cents ||
        payment.currency_id.toUpperCase() !== order.currency.toUpperCase() ||
        payment.external_reference !== order.external_reference
      ) throw new Error("payment_verification_failed");

      const payload = JSON.stringify({
        source: "web_payment_brick",
        payment_id: payment.id,
        external_reference: payment.external_reference,
        status: payment.status,
      });
      const { error: applyError } = await admin
        .schema("commercial")
        .rpc("apply_mercado_pago_payment", {
          p_event_key: `${expectedLiveMode ? "live" : "test"}:web:${payment.id}`,
          p_provider_payment_id: String(payment.id),
          p_external_reference: order.external_reference,
          p_action: "payment.created",
          p_payment_status: paymentStatus,
          p_status_detail: payment.status_detail ?? null,
          p_live_mode: expectedLiveMode,
          p_amount_cents: amountInCents(payment.transaction_amount),
          p_currency: payment.currency_id,
          p_approved_at: payment.date_approved ?? null,
          p_provider_updated_at: payment.date_last_updated ?? null,
          p_payload_sha256: await sha256Hex(payload),
        });
      if (applyError) throw applyError;

      if (shouldCancelMonthlySubscriptionsAfterAnnual(
        order.product_code,
        order.billing_mode,
        paymentStatus,
      )) {
        await tryCancelMonthlySubscriptionsAfterAnnualApproval(
          user.id,
          admin,
          config.accessToken,
        );
      }

      return jsonResponse(request, {
        order_id: order.order_id,
        status: paymentStatus,
      }, 201);
    } catch (error) {
      try {
        await admin.schema("commercial").rpc("fail_checkout_order", {
          p_user_id: user.id,
          p_order_id: order.order_id,
          p_reason: error instanceof Error ? error.message : "provider_error",
        });
      } catch {
        // Preserve the original provider error if the audit update fails.
      }
      throw error;
    }
  } catch (error) {
    return handledError(request, error);
  }
});
