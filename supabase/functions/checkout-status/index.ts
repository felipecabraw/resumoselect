import { createAdminClient, createRequestClient, requireUser } from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutStatusInput } from "../_shared/input.ts";
import {
  shouldCancelMonthlySubscriptionsAfterAnnual,
  tryCancelMonthlySubscriptionsAfterAnnualApproval,
} from "../_shared/annual_subscription.ts";
import {
  amountInCents,
  fetchOrder,
  fetchPayment,
  mercadoPagoConfig,
  providerPaymentEnvironmentMatches,
  providerSearchDate,
  searchOrdersByExternalReference,
  searchAuthorizedPayments,
  sha256Hex,
} from "../_shared/mercado_pago.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const client = createRequestClient(request);
    const user = await requireUser(request, client);
    const input = parseCheckoutStatusInput(await request.json());
    const { data, error } = await client
      .schema("commercial")
      .from("payment_orders")
      .select(
        "id,status,product_code,expected_amount_cents,currency,approved_at,access_until,updated_at,created_at,external_reference,environment,billing_mode,provider_subscription_id",
      )
      .eq("id", input.requestId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("checkout_order_not_found");

    if (
      data.status !== "approved" &&
      (
        data.billing_mode === "one_time" ||
        (
          data.billing_mode === "recurring" &&
          typeof data.provider_subscription_id === "string" &&
          data.provider_subscription_id
        )
      )
    ) {
      try {
        const config = mercadoPagoConfig();
        if (
          config.enabled &&
          data.billing_mode === "recurring" &&
          typeof data.provider_subscription_id === "string" &&
          data.provider_subscription_id
        ) {
          const invoices = await searchAuthorizedPayments(
            data.provider_subscription_id,
            config.accessToken,
          );
          const approvedInvoice = invoices.find((invoice) =>
            invoice.paymentId &&
            invoice.paymentStatus?.toLowerCase() === "approved"
          );
          if (approvedInvoice?.paymentId) {
            const payment = await fetchPayment(
              approvedInvoice.paymentId,
              config.accessToken,
            );
            const expectedLiveMode = config.environment === "production";
            const externalReference = payment.external_reference ??
              approvedInvoice.externalReference;
            if (
              config.environment === data.environment &&
              providerPaymentEnvironmentMatches(config.environment, payment.live_mode) &&
              payment.status.toLowerCase() === "approved" &&
              amountInCents(payment.transaction_amount) ===
                data.expected_amount_cents &&
              payment.currency_id.toUpperCase() === data.currency.toUpperCase() &&
              externalReference === data.external_reference
            ) {
              const reconciliationPayload = JSON.stringify({
                source: "authorized_payment_search",
                subscription_id: data.provider_subscription_id,
                invoice_id: approvedInvoice.id,
                payment_id: payment.id,
                provider_updated_at: approvedInvoice.providerUpdatedAt,
              });
              const admin = createAdminClient();
              const { error: applyError } = await admin
                .schema("commercial")
                .rpc("apply_mercado_pago_payment", {
                  p_event_key: `${expectedLiveMode ? "live" : "test"}:reconcile:${approvedInvoice.id}:${payment.id}`,
                  p_provider_payment_id: String(payment.id),
                  p_external_reference: externalReference,
                  p_action: "subscription_authorized_payment.reconcile",
                  p_payment_status: payment.status,
                  p_status_detail: payment.status_detail ?? null,
                  p_live_mode: expectedLiveMode,
                  p_amount_cents: amountInCents(payment.transaction_amount),
                  p_currency: payment.currency_id,
                  p_approved_at: payment.date_approved ?? null,
                  p_provider_updated_at: payment.date_last_updated ??
                    approvedInvoice.providerUpdatedAt,
                  p_payload_sha256: await sha256Hex(reconciliationPayload),
                });
              if (applyError) throw applyError;
            }
          }
        } else if (config.enabled && data.billing_mode === "one_time") {
          // Orders API does not always deliver a usable webhook for a seller
          // test account. Reconcile the canonical order by its external
          // reference while the client is checking its order.
          const providerOrderIds = await searchOrdersByExternalReference(
            data.external_reference,
            config.accessToken,
            providerSearchDate(data.created_at),
            new Date().toISOString(),
          );
          const expectedLiveMode = config.environment === "production";
          for (const providerOrderId of providerOrderIds.slice(0, 5)) {
            const payment = await fetchOrder(
              providerOrderId,
              config.accessToken,
              config.environment,
              data.currency,
            );
            const externalReference = payment.external_reference;
            if (
              config.environment !== data.environment ||
              !providerPaymentEnvironmentMatches(
                config.environment,
                payment.live_mode,
              ) ||
              payment.status.toLowerCase() !== "approved" ||
              amountInCents(payment.transaction_amount) !==
                data.expected_amount_cents ||
              payment.currency_id.toUpperCase() !== data.currency.toUpperCase() ||
              externalReference !== data.external_reference
            ) continue;

            const reconciliationPayload = JSON.stringify({
              source: "payment_search",
              payment_id: payment.id,
              external_reference: externalReference,
            });
            const admin = createAdminClient();
            const { error: applyError } = await admin
              .schema("commercial")
              .rpc("apply_mercado_pago_payment", {
                p_event_key: `${expectedLiveMode ? "live" : "test"}:reconcile:${payment.id}`,
                p_provider_payment_id: String(payment.id),
                p_external_reference: externalReference,
                p_action: "payment.reconcile",
                p_payment_status: payment.status,
                p_status_detail: payment.status_detail ?? null,
                p_live_mode: expectedLiveMode,
                p_amount_cents: amountInCents(payment.transaction_amount),
                p_currency: payment.currency_id,
                p_approved_at: payment.date_approved ?? null,
                p_provider_updated_at: payment.date_last_updated ?? null,
                p_payload_sha256: await sha256Hex(reconciliationPayload),
              });
            if (applyError) throw applyError;
            break;
          }
        }
      } catch (reconciliationError) {
        // Keep the normal pending response while a provider lookup is
        // unavailable; the signed webhook remains the primary path.
        console.error("Commercial checkout reconciliation failed", reconciliationError);
      }
    }

    const { data: refreshed, error: refreshError } = await client
      .schema("commercial")
      .from("payment_orders")
      .select(
        "id,status,product_code,expected_amount_cents,currency,approved_at,access_until,updated_at",
      )
      .eq("id", input.requestId)
      .maybeSingle();
    if (refreshError) throw refreshError;

    if (
      refreshed?.status === "approved" &&
      shouldCancelMonthlySubscriptionsAfterAnnual(
        refreshed.product_code,
        data.billing_mode,
        "approved",
      )
    ) {
      try {
        const config = mercadoPagoConfig();
        if (config.enabled) {
          await tryCancelMonthlySubscriptionsAfterAnnualApproval(
            user.id,
            createAdminClient(),
            config.accessToken,
          );
        }
      } catch (automaticCancellationError) {
        console.error(
          "Automatic annual subscription cancellation retry failed",
          automaticCancellationError,
        );
      }
    }
    return jsonResponse(request, { order: refreshed ?? data });
  } catch (error) {
    return handledError(request, error);
  }
});
