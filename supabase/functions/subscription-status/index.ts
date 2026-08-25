import {
  createAdminClient,
  createRequestClient,
  requireUser,
} from "../_shared/auth.ts";
import { handledError } from "../_shared/errors.ts";
import { jsonResponse, methodGuard } from "../_shared/http.ts";
import { parseCheckoutStatusInput } from "../_shared/input.ts";
import {
  fetchSubscription,
  mercadoPagoConfig,
} from "../_shared/mercado_pago.ts";
import {
  parseStoredSubscription,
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
    const { data, error } = await admin
      .schema("commercial")
      .rpc("current_subscription", { p_user_id: user.id });
    if (error) throw error;
    if (data === null) {
      return jsonResponse(request, { subscription: null });
    }

    let stored: StoredSubscription = parseStoredSubscription(data);
    const config = mercadoPagoConfig();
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
    });
  } catch (error) {
    return handledError(request, error);
  }
});
