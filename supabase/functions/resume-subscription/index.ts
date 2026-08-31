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
  resumeSubscription,
} from "../_shared/mercado_pago.ts";
import {
  parseStoredSubscription,
  publicSubscriptionSummary,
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
    if (stored.lifecycle === "active") {
      return jsonResponse(request, {
        subscription: publicSubscriptionSummary(stored),
      });
    }
    if (
      stored.lifecycle !== "cancellation_scheduled"
      || !stored.canResume
      || !stored.accessUntil
      || Date.parse(stored.accessUntil) <= Date.now()
    ) {
      throw new Error("subscription_not_resumable");
    }

    const config = mercadoPagoConfig();
    if (!config.enabled) throw new Error("payments_disabled");
    const currentProvider = await fetchSubscription(
      stored.subscriptionId,
      config.accessToken,
    );
    const resumedProvider = currentProvider.status === "authorized"
      ? currentProvider
      : await resumeSubscription(
        stored.subscriptionId,
        config.accessToken,
        fetch,
        currentProvider,
      );
    const provider = await fetchSubscription(
      stored.subscriptionId,
      config.accessToken,
    ).catch(() => resumedProvider);
    const sync = subscriptionSyncInput(stored, provider);
    const { data: synced, error: syncError } = await admin
      .schema("commercial")
      .rpc("sync_subscription_lifecycle", {
        p_user_id: user.id,
        ...sync,
      });
    if (syncError) throw syncError;

    return jsonResponse(request, {
      subscription: publicSubscriptionSummary(
        parseStoredSubscription(synced),
      ),
    });
  } catch (error) {
    return handledError(request, error);
  }
});
