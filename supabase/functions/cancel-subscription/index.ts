import {
  createAdminClient,
  createRequestClient,
  requireUser,
} from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutStatusInput } from "../_shared/input.ts";
import {
  cancelSubscription,
  fetchSubscription,
  mercadoPagoConfig,
} from "../_shared/mercado_pago.ts";
import {
  parseStoredSubscription,
  publicSubscriptionSummary,
  selectCancellableSubscriptionOrders,
  subscriptionSyncInput,
} from "../_shared/subscription.ts";

Deno.serve(async (request) => {
  const guarded = methodGuard(request);
  if (guarded) return guarded;

  try {
    const requestClient = createRequestClient(request);
    const user = await requireUser(request, requestClient);
    parseCheckoutStatusInput(await request.json());
    const admin = createAdminClient();
    const { data, error } = await admin
      .schema("commercial")
      .rpc("current_subscription", { p_user_id: user.id });
    if (error) throw error;
    if (data === null) throw new Error("subscription_not_found");

    const stored = parseStoredSubscription(data);
    const config = mercadoPagoConfig();
    if (!config.enabled) throw new Error("payments_disabled");

    const { data: orderRows, error: ordersError } = await admin
      .schema("commercial")
      .rpc("cancellable_subscription_candidates", { p_user_id: user.id });
    if (ordersError) throw ordersError;
    const candidates = selectCancellableSubscriptionOrders(orderRows);
    if (!candidates.length) {
      if (stored.lifecycle === "cancellation_scheduled") {
        return jsonResponse(request, {
          subscription: publicSubscriptionSummary(stored),
        });
      }
      throw new Error("subscription_not_cancellable");
    }

    for (const candidate of candidates) {
      const currentProvider = await fetchSubscription(
        candidate.subscriptionId,
        config.accessToken,
      );
      const cancelledProvider = currentProvider.status === "cancelled"
        ? currentProvider
        : await cancelSubscription(
          candidate.subscriptionId,
          config.accessToken,
          fetch,
          currentProvider,
        );
      const provider = await fetchSubscription(
        candidate.subscriptionId,
        config.accessToken,
      ).catch(() => cancelledProvider);
      const candidateStored = parseStoredSubscription({
        order_id: candidate.orderId,
        subscription_id: candidate.subscriptionId,
        lifecycle: "active",
        plan_code: "resumoselect_pro_30d",
        amount_cents: candidate.amountCents,
        currency: candidate.currency,
        last_payment_at: null,
        next_payment_at: null,
        access_until: stored.accessUntil,
        cancelled_at: null,
        can_cancel: true,
      });
      const sync = subscriptionSyncInput(candidateStored, provider);
      const { error: syncError } = await admin
        .schema("commercial")
        .rpc("sync_subscription_lifecycle", {
          p_user_id: user.id,
          ...sync,
        });
      if (syncError) throw syncError;
    }

    const { data: synced, error: refreshError } = await admin
      .schema("commercial")
      .rpc("current_subscription", { p_user_id: user.id });
    if (refreshError) throw refreshError;
    if (!synced) throw new Error("subscription_not_found");

    return jsonResponse(request, {
      subscription: publicSubscriptionSummary(
        parseStoredSubscription(synced),
      ),
    });
  } catch (error) {
    return handledError(request, error);
  }
});
