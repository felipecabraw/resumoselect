import {
  automaticSubscriptionSyncInput,
  cancelMonthlySubscriptionsAfterAnnualApproval,
  shouldCancelMonthlySubscriptionsAfterAnnual,
  type AutomaticMonthlyCancellationDependencies,
} from "./annual_subscription.ts";

const NOW = "2026-09-04T12:00:00.000Z";

Deno.test("clears the next billing date when the provider pauses a subscription", () => {
  const input = automaticSubscriptionSyncInput(
    {
      orderId: "10000000-0000-4000-8000-000000000001",
      subscriptionId: "preapproval-active",
      amountCents: 1990,
      currency: "BRL",
    },
    {
      id: "preapproval-active",
      status: "paused",
      nextPaymentDate: "2026-10-04T12:00:00.000Z",
      transactionAmount: 19.9,
      currencyId: "BRL",
      dateCreated: NOW,
      lastModified: NOW,
    },
    NOW,
  );

  if (input.p_next_payment_at !== null || input.p_provider_status !== "paused") {
    throw new Error(`unexpected paused sync input: ${JSON.stringify(input)}`);
  }
});

Deno.test("only an approved annual order triggers automatic monthly cancellation", () => {
  if (!shouldCancelMonthlySubscriptionsAfterAnnual(
    "resumoselect_pro_365d",
    "one_time",
    "approved",
  )) {
    throw new Error("approved annual payment must trigger cancellation");
  }
  if (shouldCancelMonthlySubscriptionsAfterAnnual(
    "resumoselect_pro_30d",
    "recurring",
    "approved",
  )) {
    throw new Error("monthly payment must not trigger cancellation");
  }
  if (shouldCancelMonthlySubscriptionsAfterAnnual(
    "resumoselect_pro_365d",
    "one_time",
    "pending",
  )) {
    throw new Error("pending annual payment must not trigger cancellation");
  }
});

function dependencies(
  overrides: Partial<AutomaticMonthlyCancellationDependencies> = {},
) {
  const calls = {
    fetch: [] as string[],
    cancel: [] as string[],
    sync: [] as string[],
    failure: [] as string[],
  };
  const base: AutomaticMonthlyCancellationDependencies = {
    listCandidates: async () => [
      {
        id: "10000000-0000-4000-8000-000000000001",
        provider_subscription_id: "preapproval-active",
        provider_subscription_status: "authorized",
        status: "approved",
        expected_amount_cents: 1990,
        currency: "BRL",
        access_until: "2026-10-04T12:00:00.000Z",
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        provider_subscription_id: "preapproval-paused",
        provider_subscription_status: "paused",
        status: "pending",
        expected_amount_cents: 1990,
        currency: "BRL",
        access_until: null,
      },
      {
        id: "10000000-0000-4000-8000-000000000003",
        provider_subscription_id: "preapproval-cancelled",
        provider_subscription_status: "cancelled",
        status: "approved",
        expected_amount_cents: 1990,
        currency: "BRL",
        access_until: "2026-10-04T12:00:00.000Z",
      },
    ],
    fetchSubscription: async (subscriptionId) => {
      calls.fetch.push(subscriptionId);
      return {
        id: subscriptionId,
        status: subscriptionId === "preapproval-paused" ? "paused" : "authorized",
        nextPaymentDate: "2026-10-04T12:00:00.000Z",
        transactionAmount: 19.9,
        currencyId: "BRL",
        dateCreated: NOW,
        lastModified: NOW,
      };
    },
    cancelSubscription: async (subscriptionId) => {
      calls.cancel.push(subscriptionId);
      return {
        id: subscriptionId,
        status: "paused",
        nextPaymentDate: null,
        transactionAmount: 19.9,
        currencyId: "BRL",
        dateCreated: NOW,
        lastModified: NOW,
      };
    },
    syncSubscription: async (_userId, candidate) => {
      calls.sync.push(candidate.subscriptionId);
    },
    recordFailure: async (_userId, candidate) => {
      calls.failure.push(candidate.subscriptionId);
    },
  };
  return {
    calls,
    dependencies: { ...base, ...overrides },
  };
}

Deno.test("pauses active monthly subscriptions after an approved annual payment", async () => {
  const { calls, dependencies: deps } = dependencies();

  const result = await cancelMonthlySubscriptionsAfterAnnualApproval(
    "20000000-0000-4000-8000-000000000001",
    deps,
    NOW,
  );

  if (result.attempted !== 2 || result.succeeded !== 2 || result.failed !== 0) {
    throw new Error(`unexpected cancellation result: ${JSON.stringify(result)}`);
  }
  if (calls.cancel.join(",") !== "preapproval-active") {
    throw new Error(`unexpected provider cancellations: ${calls.cancel.join(",")}`);
  }
  if (calls.sync.join(",") !== "preapproval-active,preapproval-paused") {
    throw new Error(`unexpected lifecycle syncs: ${calls.sync.join(",")}`);
  }
});

Deno.test("records a monthly cancellation failure without blocking annual activation", async () => {
  const { calls, dependencies: deps } = dependencies({
    cancelSubscription: async () => {
      throw new Error("temporary_provider_failure");
    },
  });

  const result = await cancelMonthlySubscriptionsAfterAnnualApproval(
    "20000000-0000-4000-8000-000000000001",
    deps,
    NOW,
  );

  if (result.failed !== 1 || result.succeeded !== 1) {
    throw new Error(`unexpected failure result: ${JSON.stringify(result)}`);
  }
  if (calls.failure.join(",") !== "preapproval-active") {
    throw new Error(`unexpected failure audits: ${calls.failure.join(",")}`);
  }
});
