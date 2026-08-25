# Subscription Account Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the ResumeSelect account screen reflect the canonical Mercado Pago subscription, show billing dates, prevent duplicate monthly subscriptions, and cancel renewal with two confirmations while preserving paid access.

**Architecture:** Add a server-owned subscription lifecycle summary backed by the existing payment order and period tables, refreshed from Mercado Pago through authenticated Edge Functions. The React client consumes only normalized non-sensitive data, gives an active paid subscription precedence over stale pending attempts, and performs cancellation only through a dedicated backend endpoint.

**Tech Stack:** React 19, TypeScript, Vitest, Supabase Edge Functions/Deno, PostgreSQL migrations and pgTAP, Mercado Pago Subscriptions API, Tauri 2.

**Spec:** `docs/superpowers/specs/2026-08-25-subscription-account-management-design.md`

## Global Constraints

- Use only Supabase project `oembaepwgmpvonoxstdl`.
- Never use Docker, WSL, local Supabase, `supabase start`, `--local`, or local database tests.
- Before remote DDL, verify the linked project and run `npx supabase db push --dry-run --linked`.
- Do not alter secrets, Auth, SMTP, Mercado Pago credentials, or billing activation.
- Cancellation stops future renewal and preserves access through the already-paid `valid_until` date.
- An active paid subscription always takes visual and operational precedence over newer pending attempts.
- Do not push Git changes; provide a verified preview setup first.

## File Structure

- Create `src/lib/subscriptions.ts`: typed client for subscription status and cancellation.
- Create `src/lib/subscriptions.test.ts`: parser, state precedence, error mapping, and cancellation tests.
- Create `supabase/functions/subscription-status/index.ts`: authenticated canonical subscription summary endpoint.
- Create `supabase/functions/cancel-subscription/index.ts`: authenticated idempotent cancellation endpoint.
- Modify `supabase/functions/_shared/mercado_pago.ts`: provider subscription fetch/update parsers.
- Modify `supabase/functions/_shared/mercado_pago_test.ts`: provider contract tests.
- Modify `supabase/functions/_shared/errors.ts`: stable user-safe subscription error codes.
- Modify `supabase/functions/create-checkout/index.ts`: reject duplicate monthly subscriptions before provider calls.
- Modify `src/App.tsx`: refresh canonical subscription state and remove permanent ten-second polling.
- Modify `src/components/CommercialAccess.tsx`: plan summary, lifecycle copy, billing dates, and two-step cancellation.
- Modify `src/components/CommercialAccess.test.tsx`: account-state and cancellation-flow tests.
- Modify `src/index.css`: styles for the account summary and confirmation panel.
- Create a CLI-generated migration named `subscription_account_management`: lifecycle columns, current-subscription RPC, duplicate guard, and server-only permissions.
- Modify `supabase/tests/commercial_recurring_billing_test.sql`: precedence, duplicate guard, paid-access preservation, and idempotency coverage.
- Modify `docs/mercado-pago-homologation-checklist.md`: end-to-end approval and cancellation evidence.

---

### Task 1: Canonical subscription domain model

**Files:**
- Create: `src/lib/subscriptions.ts`
- Test: `src/lib/subscriptions.test.ts`

**Interfaces:**
- Produces: `SubscriptionLifecycle`, `SubscriptionSummary`, and `SubscriptionService` with `status(): Promise<SubscriptionSummary | null>` and `cancel(): Promise<SubscriptionSummary>`.
- Consumes: Supabase authenticated function invocation.

- [ ] **Step 1: Write failing parser tests**

Cover an active monthly response containing `amount_cents`, `currency`, `last_payment_at`, `next_payment_at`, `access_until`, `cancelled_at`, and `can_cancel`; cover a cancelled response and malformed dates.

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `npx vitest run src/lib/subscriptions.test.ts --pool=forks --poolOptions.forks.singleFork=true --no-file-parallelism`

Expected: FAIL because `subscriptions.ts` and its exported types do not exist.

- [ ] **Step 3: Implement the minimal typed service**

Define lifecycle values `awaiting_first_charge | active | cancellation_scheduled | past_due | ended`, validate ISO dates and BRL values, and map `subscription_not_found`, `subscription_not_cancellable`, and network failures to Portuguese messages.

- [ ] **Step 4: Run the focused test and confirm GREEN**

Run the Step 2 command and require all tests to pass.

- [ ] **Step 5: Commit only Task 1 files**

Commit message: `feat: add subscription account client`

### Task 2: Mercado Pago subscription provider contracts

**Files:**
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/functions/_shared/mercado_pago_test.ts`

**Interfaces:**
- Produces: `fetchSubscription(subscriptionId, accessToken, fetcher?)` and `cancelSubscription(subscriptionId, accessToken, fetcher?)`.
- Returns: normalized provider status, `nextPaymentDate`, amount, currency, and cancellation timestamp without payer or card data.

- [ ] **Step 1: Write failing Deno tests**

Assert `GET /preapproval/{id}` parses `authorized`, `paused`, and `cancelled`; assert `PUT /preapproval/{id}` sends only `{ status: "cancelled" }`; assert a second cancellation of an already-cancelled subscription returns the normalized cancelled object; reject invalid IDs and malformed provider responses.

- [ ] **Step 2: Run the provider tests and confirm RED**

Run: `npx --yes deno test --allow-env supabase/functions/_shared/mercado_pago_test.ts`

Expected: FAIL because the fetch and cancel helpers are missing.

- [ ] **Step 3: Implement provider helpers**

Use the existing `API_BASE`, bearer token pattern, 15-second timeout, strict subscription ID validation, and provider-safe errors. Do not return payer email, card token, or access token.

- [ ] **Step 4: Run the provider tests and confirm GREEN**

Run the Step 2 command and require all tests to pass.

- [ ] **Step 5: Commit only Task 2 files**

Commit message: `feat: add Mercado Pago subscription lifecycle client`

### Task 3: Database lifecycle and duplicate-subscription guard

**Files:**
- Create: migration generated by `npx supabase migration new subscription_account_management`
- Modify: `supabase/tests/commercial_recurring_billing_test.sql`

**Interfaces:**
- Produces: server-only RPC `commercial.current_subscription(uuid)` and lifecycle fields on recurring payment orders.
- Changes: `commercial.create_checkout_order(...)` rejects a new monthly order when the user already has a paid active recurring order or a cancellation-scheduled order whose paid access has not ended.

- [ ] **Step 1: Extend pgTAP expectations before DDL**

Add assertions that an approved recurring order outranks a newer pending order, duplicate monthly creation raises `active_subscription_exists`, cancellation metadata does not reduce `entitlements.valid_until`, and repeated cancellation-state writes remain unchanged.

- [ ] **Step 2: Generate the migration through the CLI**

Run: `npx supabase migration new subscription_account_management`

Record the exact generated path and use only that file for the DDL.

- [ ] **Step 3: Implement minimal DDL**

Add nullable provider lifecycle fields (`provider_subscription_status`, `next_payment_at`, `subscription_cancelled_at`) with constraints; create the server-only current-subscription RPC; update the checkout-order function with the active-subscription guard; revoke public/anon/authenticated execution and grant service role only.

- [ ] **Step 4: Validate locally without a local database**

Run `git diff --check --` with the exact migration path printed by Step 2 and `supabase/tests/commercial_recurring_billing_test.sql`.

Run: `npx --yes deno task --cwd supabase/functions check`

- [ ] **Step 5: Verify the linked remote target without applying DDL**

Run: `npx supabase projects list` and confirm linked project `oembaepwgmpvonoxstdl`.

Run: `npx supabase db push --dry-run --linked`.

Expected: only the new subscription management migration is pending.

- [ ] **Step 6: Stop for the repository-required remote DDL authorization checkpoint**

Do not apply the migration until the user explicitly authorizes the exact linked-project push.

### Task 4: Authenticated status and cancellation functions

**Files:**
- Create: `supabase/functions/subscription-status/index.ts`
- Create: `supabase/functions/cancel-subscription/index.ts`
- Modify: `supabase/functions/_shared/errors.ts`
- Modify: `supabase/functions/create-checkout/index.ts`
- Test: `supabase/functions/_shared/input_test.ts` if new input parsing is required.

**Interfaces:**
- `subscription-status` accepts `{ requestId: uuid }` and returns `{ subscription: SubscriptionSummary | null }`.
- `cancel-subscription` accepts `{ requestId: uuid }` and returns `{ subscription: SubscriptionSummary }`.

- [ ] **Step 1: Write failing shared-function tests**

Cover normalization of active, pending-first-charge, cancelled-with-paid-access, past-due, and ended states; cover cross-user and non-recurring rejection.

- [ ] **Step 2: Run Deno tests and confirm RED**

Run: `npx --yes deno test --allow-env supabase/functions/_shared/*_test.ts`

- [ ] **Step 3: Implement status function**

Authenticate the user, resolve the current subscription through the server-only RPC, refresh provider status when a subscription ID exists, persist normalized lifecycle data through an admin-only RPC, and return only non-sensitive summary fields.

- [ ] **Step 4: Implement idempotent cancellation function**

Authenticate ownership, return immediately when already cancelled, cancel only the current recurring subscription, re-fetch provider state, persist cancellation metadata, and leave entitlement/access dates unchanged.

- [ ] **Step 5: Add the checkout duplicate guard response**

Map `active_subscription_exists` to a stable safe error and ensure no new Mercado Pago subscription is created after the database guard rejects the order.

- [ ] **Step 6: Run function checks and confirm GREEN**

Run: `npx --yes deno test --allow-env supabase/functions/_shared/*_test.ts`

Run: `npx --yes deno task --cwd supabase/functions check`

- [ ] **Step 7: Deploy only after the schema checkpoint is satisfied**

Deploy `subscription-status`, `cancel-subscription`, and the updated `create-checkout` with JWT verification enabled. Do not change function secrets.

### Task 5: Account UI state precedence and stable verification

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/lib/storage.ts`
- Modify: `src/lib/storage.test.ts`
- Modify: `src/components/CommercialAccess.tsx`
- Modify: `src/components/CommercialAccess.test.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes: `SubscriptionService.status()` and `SubscriptionSummary` from Task 1.
- Produces: stable account view where canonical active subscription clears stale pending checkout state.

- [ ] **Step 1: Write failing component and storage tests**

Assert an active subscription displays “Assinatura confirmada”, plan value, next charge, and paid-through date; assert a pending attempt cannot replace the active summary; assert approval clears the pending checkout key; assert no permanent ten-second interval is created.

- [ ] **Step 2: Run focused Vitest tests and confirm RED**

Run: `npx vitest run src/components/CommercialAccess.test.tsx src/lib/storage.test.ts --pool=forks --poolOptions.forks.singleFork=true --no-file-parallelism`

- [ ] **Step 3: Implement canonical subscription refresh**

Refresh on account initialization, after monthly authorization, on window focus, and on manual verification. If the canonical state is active or cancellation scheduled, clear the local pending checkout immediately and do not render pending-copy from a newer attempt.

- [ ] **Step 4: Remove permanent polling**

Replace the ten-second interval with at most one delayed reconciliation after authorization plus focus/manual refresh. Keep the UI stable while waiting.

- [ ] **Step 5: Implement account summary copy**

Show state-specific Portuguese copy and separate “Próxima cobrança” from “Acesso garantido até”. Hide billing dates when unavailable rather than inventing them.

- [ ] **Step 6: Run focused tests and confirm GREEN**

Run the Step 2 command, then `npx vitest run src/lib/payments.test.ts --pool=forks --poolOptions.forks.singleFork=true --no-file-parallelism`.

- [ ] **Step 7: Commit only Task 5 files**

Commit message: `fix: show canonical subscription state`

### Task 6: Two-step cancellation UI

**Files:**
- Modify: `src/components/CommercialAccess.tsx`
- Modify: `src/components/CommercialAccess.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes: `SubscriptionService.cancel()`.
- Produces: two-step confirmation and cancellation-scheduled state without shortening access.

- [ ] **Step 1: Write failing interaction tests**

Assert the first click only opens the explanation; the final button remains disabled until the acknowledgement is checked; the second confirmation invokes cancellation once; success shows no-renewal copy and the unchanged paid-through date; failure leaves the active summary intact.

- [ ] **Step 2: Run the component test and confirm RED**

Run: `npx vitest run src/components/CommercialAccess.test.tsx --pool=forks --poolOptions.forks.singleFork=true --no-file-parallelism`

- [ ] **Step 3: Implement the two-step panel**

Use explicit buttons “Cancelar renovação” and “Confirmar cancelamento”, an acknowledgement checkbox, disabled/busy states, and a back action that has no side effects.

- [ ] **Step 4: Run the component test and confirm GREEN**

Run the Step 2 command.

- [ ] **Step 5: Commit only Task 6 files**

Commit message: `feat: add two-step subscription cancellation`

### Task 7: Remote validation and preview installer

**Files:**
- Modify: `docs/mercado-pago-homologation-checklist.md`

**Interfaces:**
- Consumes: all previous tasks.
- Produces: verified remote sandbox evidence and a local preview installer; no Git push.

- [ ] **Step 1: Apply authorized migration to the confirmed project**

Re-run `npx supabase db push --dry-run --linked`, confirm only the intended migration, then run `npx supabase db push --linked` after the explicit authorization checkpoint.

- [ ] **Step 2: Validate remote schema and advisors**

Verify migration history, lifecycle columns, function permissions, and current-subscription precedence with read-only SQL. Run Supabase security and performance advisors and separate existing warnings from new findings.

- [ ] **Step 3: Deploy and verify Edge Functions**

Deploy only the functions listed in Task 4, confirm ACTIVE versions, and verify unauthenticated requests are rejected.

- [ ] **Step 4: Run repository validation**

Run: `npm run lint`

Run: `npx vitest run --pool=forks --poolOptions.forks.singleFork=true --no-file-parallelism`

Run: `npm run build`

Run: `npx --yes deno task --cwd supabase/functions check`

Run: `git diff --check`

- [ ] **Step 5: Perform sandbox end-to-end proof**

Using the existing test account, verify approved payment wins over stale pending attempts, the next charge appears, cancellation requires both confirmations, provider state becomes cancelled, and `access_until` remains unchanged.

- [ ] **Step 6: Build and hash the preview installer**

Run: `npm run tauri:build:preview`

Compute SHA-256 for `src-tauri/target/release/bundle/nsis/ResumoSelect_0.5.0-beta.9_x64-setup.exe` and hand it to the user before any push.

- [ ] **Step 7: Update homologation evidence**

Record exact test timestamps, function versions, provider status, database state, installer path, and hash. Do not label real production billing as homologated from sandbox evidence.
