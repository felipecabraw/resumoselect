import type { SupabaseClient } from "@supabase/supabase-js";
import {
  amountInCents,
  cancelSubscription as cancelProviderSubscription,
  fetchSubscription as fetchProviderSubscription,
  type MercadoPagoSubscription,
} from "./mercado_pago.ts";
import {
  selectCancellableSubscriptionOrders,
  type CancellableSubscriptionOrder,
} from "./subscription.ts";

export function shouldCancelMonthlySubscriptionsAfterAnnual(
  productCode: string,
  billingMode: string,
  paymentStatus: string,
): boolean {
  return productCode === "resumoselect_pro_365d" &&
    billingMode === "one_time" &&
    paymentStatus.toLowerCase() === "approved";
}

export interface AutomaticMonthlyCancellationDependencies {
  listCandidates(userId: string): Promise<unknown>;
  fetchSubscription(subscriptionId: string): Promise<MercadoPagoSubscription>;
  cancelSubscription(
    subscriptionId: string,
    current: MercadoPagoSubscription,
  ): Promise<MercadoPagoSubscription>;
  syncSubscription(
    userId: string,
    candidate: CancellableSubscriptionOrder,
    provider: MercadoPagoSubscription,
  ): Promise<void>;
  recordFailure?(
    userId: string,
    candidate: CancellableSubscriptionOrder,
    reason: string,
  ): Promise<void>;
}

export interface AutomaticMonthlyCancellationResult {
  attempted: number;
  succeeded: number;
  failed: number;
}

export function automaticSubscriptionSyncInput(
  candidate: CancellableSubscriptionOrder,
  provider: MercadoPagoSubscription,
  now = new Date().toISOString(),
) {
  if (
    provider.id !== candidate.subscriptionId ||
    amountInCents(provider.transactionAmount) !== candidate.amountCents ||
    provider.currencyId !== candidate.currency
  ) {
    throw new Error("subscription_provider_mismatch");
  }
  return {
    p_order_id: candidate.orderId,
    p_provider_status: provider.status,
    p_next_payment_at: provider.status === "paused" || provider.status === "cancelled"
      ? null
      : provider.nextPaymentDate,
    p_cancelled_at: provider.status === "cancelled"
      ? provider.lastModified ?? now
      : null,
  };
}

export async function cancelMonthlySubscriptionsAfterAnnualApproval(
  userId: string,
  dependencies: AutomaticMonthlyCancellationDependencies,
  now = new Date().toISOString(),
): Promise<AutomaticMonthlyCancellationResult> {
  if (!userId.trim()) throw new Error("invalid_subscription_identity");

  const candidates = selectCancellableSubscriptionOrders(
    await dependencies.listCandidates(userId),
    now,
  );
  const result: AutomaticMonthlyCancellationResult = {
    attempted: candidates.length,
    succeeded: 0,
    failed: 0,
  };

  for (const candidate of candidates) {
    try {
      const current = await dependencies.fetchSubscription(
        candidate.subscriptionId,
      );
      const provider = current.status === "paused" || current.status === "cancelled"
        ? current
        : await dependencies.cancelSubscription(
          candidate.subscriptionId,
          current,
        );
      await dependencies.syncSubscription(userId, candidate, provider);
      result.succeeded += 1;
    } catch (error) {
      result.failed += 1;
      const reason = error instanceof Error ? error.message : "provider_error";
      try {
        await dependencies.recordFailure?.(userId, candidate, reason);
      } catch (auditError) {
        console.error(
          "Automatic annual subscription cancellation audit failed",
          auditError,
        );
      }
    }
  }

  return result;
}

export function createAutomaticMonthlyCancellationDependencies(
  admin: SupabaseClient,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): AutomaticMonthlyCancellationDependencies {
  return {
    async listCandidates(userId) {
      const { data, error } = await admin
        .schema("commercial")
        .rpc("cancellable_subscription_candidates", { p_user_id: userId });
      if (error) throw error;
      return data;
    },
    fetchSubscription(subscriptionId) {
      return fetchProviderSubscription(subscriptionId, accessToken, fetcher);
    },
    cancelSubscription(subscriptionId, current) {
      return cancelProviderSubscription(
        subscriptionId,
        accessToken,
        fetcher,
        current,
      );
    },
    async syncSubscription(userId, candidate, provider) {
      const sync = automaticSubscriptionSyncInput(candidate, provider);
      const { error } = await admin
        .schema("commercial")
        .rpc("sync_subscription_lifecycle", {
          p_user_id: userId,
          ...sync,
        });
      if (error) throw error;
    },
    async recordFailure(_userId, candidate, reason) {
      const { error } = await admin
        .schema("commercial")
        .from("payment_audit_log")
        .insert({
          order_id: candidate.orderId,
          event_name: "annual_subscription_cancellation_failed",
          details: {
            provider_subscription_id: candidate.subscriptionId,
            reason: reason.slice(0, 200),
          },
        });
      if (error) throw error;
    },
  };
}

export async function tryCancelMonthlySubscriptionsAfterAnnualApproval(
  userId: string,
  admin: SupabaseClient,
  accessToken: string,
): Promise<AutomaticMonthlyCancellationResult | null> {
  try {
    const result = await cancelMonthlySubscriptionsAfterAnnualApproval(
      userId,
      createAutomaticMonthlyCancellationDependencies(admin, accessToken),
    );
    if (result.failed > 0) {
      console.error(
        "Automatic annual subscription cancellation partially failed",
        result,
      );
    }
    return result;
  } catch (error) {
    console.error("Automatic annual subscription cancellation failed", error);
    return null;
  }
}
