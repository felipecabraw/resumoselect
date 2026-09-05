import {
  createAdminClient,
  createRequestClient,
  requireUser,
} from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutStatusInput } from "../_shared/input.ts";
import {
  tryCancelMonthlySubscriptionsAfterAnnualApproval,
} from "../_shared/annual_subscription.ts";
import {
  amountInCents,
  fetchOrder,
  fetchSubscription,
  mercadoPagoConfig,
  providerPaymentEnvironmentMatches,
  providerSearchDate,
  searchOrdersByExternalReference,
  sha256Hex,
} from "../_shared/mercado_pago.ts";
import {
  parseStoredSubscription,
  publicOneTimePaymentSummary,
  publicSubscriptionSummary,
  subscriptionSyncInput,
  type StoredSubscription,
} from "../_shared/subscription.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const requestClient = createRequestClient(request);
    const user = await requireUser(request, requestClient);
    parseCheckoutStatusInput(await request.json());
    const admin = createAdminClient();
    const { data: initialData, error } = await admin
      .schema("commercial")
      .rpc("current_subscription", { p_user_id: user.id });
    if (error) throw error;
    let data = initialData;
    const config = mercadoPagoConfig();
    const { data: initialAnnualOrder, error: annualError } = await requestClient
      .schema("commercial")
      .from("payment_orders")
      .select(
        "id,external_reference,created_at,environment,product_code,expected_amount_cents,currency,approved_at,access_until",
      )
      .eq("user_id", user.id)
      .eq("billing_mode", "one_time")
      .eq("product_code", "resumoselect_pro_365d")
      .eq("status", "approved")
      .gt("access_until", new Date().toISOString())
      .order("access_until", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (annualError) throw annualError;
    let annualOrder = initialAnnualOrder;

    if (annualOrder && config.enabled) {
      try {
        const providerOrderIds = await searchOrdersByExternalReference(
          annualOrder.external_reference,
          config.accessToken,
          providerSearchDate(annualOrder.created_at),
          new Date().toISOString(),
        );
        const expectedLiveMode = config.environment === "production";
        for (const providerOrderId of providerOrderIds.slice(0, 5)) {
          const payment = await fetchOrder(
            providerOrderId,
            config.accessToken,
            config.environment,
            annualOrder.currency,
          );
          if (
            config.environment !== annualOrder.environment ||
            !providerPaymentEnvironmentMatches(config.environment, payment.live_mode) ||
            amountInCents(payment.transaction_amount) !== annualOrder.expected_amount_cents ||
            payment.currency_id.toUpperCase() !== annualOrder.currency ||
            payment.external_reference !== annualOrder.external_reference
          ) continue;
          const payload = JSON.stringify({
            source: "subscription_status_reconcile",
            payment_id: payment.id,
            status: payment.status,
          });
          const { error: applyError } = await admin
            .schema("commercial")
            .rpc("apply_mercado_pago_payment", {
              p_event_key: `${expectedLiveMode ? "live" : "test"}:subscription-status:${payment.id}:${payment.status}:${payment.date_last_updated ?? "unknown"}`,
              p_provider_payment_id: String(payment.id),
              p_external_reference: annualOrder.external_reference,
              p_action: "order.reconcile",
              p_payment_status: payment.status,
              p_status_detail: payment.status_detail ?? null,
              p_live_mode: expectedLiveMode,
              p_amount_cents: amountInCents(payment.transaction_amount),
              p_currency: payment.currency_id,
              p_approved_at: payment.date_approved ?? null,
              p_provider_updated_at: payment.date_last_updated ?? null,
              p_payload_sha256: await sha256Hex(payload),
            });
          if (applyError) throw applyError;
          break;
        }
        const refreshedAnnual = await requestClient
          .schema("commercial")
          .from("payment_orders")
          .select("id,external_reference,created_at,environment,product_code,expected_amount_cents,currency,approved_at,access_until")
          .eq("user_id", user.id)
          .eq("billing_mode", "one_time")
          .eq("product_code", "resumoselect_pro_365d")
          .eq("status", "approved")
          .gt("access_until", new Date().toISOString())
          .order("access_until", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (refreshedAnnual.error) throw refreshedAnnual.error;
        annualOrder = refreshedAnnual.data;
      } catch (reconciliationError) {
        console.error("Annual payment status refresh failed", reconciliationError);
      }
    }
    const oneTimePayment = annualOrder
      ? publicOneTimePaymentSummary(annualOrder)
      : null;

    if (annualOrder && data !== null && config.enabled) {
      await tryCancelMonthlySubscriptionsAfterAnnualApproval(
        user.id,
        admin,
        config.accessToken,
      );
      const { data: refreshed, error: refreshError } = await admin
        .schema("commercial")
        .rpc("current_subscription", { p_user_id: user.id });
      if (refreshError) throw refreshError;
      data = refreshed;
    }

    if (data === null) {
      return jsonResponse(request, {
        subscription: null,
        one_time_payment: oneTimePayment,
      });
    }

    let stored: StoredSubscription = parseStoredSubscription(data);
    if (config.enabled) {
      try {
        const provider = await fetchSubscription(
          stored.subscriptionId,
          config.accessToken,
        );
        const sync = subscriptionSyncInput(stored, provider);
        const { data: synced, error: syncError } = await admin
          .schema("commercial")
          .rpc("sync_subscription_lifecycle", {
            p_user_id: user.id,
            ...sync,
          });
        if (syncError) throw syncError;
        stored = parseStoredSubscription(synced);
      } catch (providerError) {
        console.error("Subscription status refresh failed", providerError);
      }
    }

    return jsonResponse(request, {
      subscription: publicSubscriptionSummary(stored),
      one_time_payment: oneTimePayment,
    });
  } catch (error) {
    return handledError(request, error);
  }
});
