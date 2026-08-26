# Commercial Billing Model Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align the ResumoSelect commercial flow with a recurring monthly card subscription and a non-recurring annual purchase that grants 12 months of access.

**Architecture:** Keep all prices, durations, billing modes, and provider decisions server-owned. The monthly plan will use Mercado Pago Subscriptions and the annual plan will continue using a hosted one-time Checkout Pro preference. Both flows will create an internal order first, identify the user through an opaque external reference, validate provider notifications server-side, and apply entitlements atomically. The seven-day app trial remains independent and does not collect card data.

**Tech Stack:** React/TypeScript, Vitest, Supabase Edge Functions with Deno, PostgreSQL migrations/RLS, Mercado Pago APIs, Tauri Windows client.

## Global Constraints

- Use exclusively the external Supabase project `oembaepwgmpvonoxstdl`.
- Never start, install, or use Docker, WSL, `supabase start`, `--local`, `supabase db reset --local`, or `supabase test db` on this computer.
- Before an authorized migration, check the linked project and run `npx supabase db push --dry-run --linked`.
- Do not alter secrets, SMTP, Auth configuration, Mercado Pago production settings, or billing activation without explicit authorization.
- Do not collect or store CPF in the application; the payment provider may request it in its own checkout.
- Monthly checkout must state recurring card billing and provide a provider-supported cancellation path.
- Annual checkout must state one payment for 12 months with no automatic renewal.
- After trial expiry, reading, export, and backup remain available; creation, capture, and editing remain blocked until paid access is active.

---

### Task 1: Encode the commercial catalog and billing semantics

**Files:**
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `src/lib/payments.ts`
- Test: `supabase/functions/_shared/mercado_pago_test.ts`
- Test: `src/lib/payments.test.ts`

**Interfaces:**
- `COMMERCIAL_PLANS.monthly` produces `billingMode: "recurring"`, monthly card subscription metadata, and `1990` BRL cents.
- `COMMERCIAL_PLANS.annual` produces `billingMode: "one_time"`, `365` access days, and `15990` BRL cents.
- The client accepts a provider checkout response with a generic `checkoutId` and `checkoutType` instead of assuming every checkout id is a preference id.

- [ ] **Step 1: Write failing tests** for the two billing modes, annual one-time copy metadata, monthly recurring metadata, and both accepted checkout response shapes.
- [ ] **Step 2: Run only the focused Vitest and Deno tests** and verify they fail because the current catalog treats both plans as Checkout Pro preferences.
- [ ] **Step 3: Implement the smallest typed catalog and response normalization** without changing production secrets or external settings.
- [ ] **Step 4: Run the focused tests again** and verify they pass.

### Task 2: Add server-side order fields for recurring subscriptions

**Files:**
- Create: `supabase/migrations/20260816_add_recurring_billing_orders.sql`
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/functions/create-checkout/index.ts`

**Interfaces:**
- `commercial.payment_orders.billing_mode` is either `one_time` or `recurring`.
- `commercial.payment_orders.provider_subscription_id` stores only the Mercado Pago preapproval id for monthly orders.
- The order RPC validates the product code, amount, duration, and billing mode together; the client cannot choose any of those independently.

- [ ] **Step 1: Add migration tests or SQL assertions** covering defaults, allowed billing modes, one-to-one subscription ids, and existing annual/legacy rows.
- [ ] **Step 2: Run the focused external-safe SQL validation path** without starting local Supabase.
- [ ] **Step 3: Add the migration and update the order RPCs** to persist billing mode and provider subscription id.
- [ ] **Step 4: Run the migration dry-run against the linked project only after explicit authorization**; do not push it in this implementation cycle without that authorization.

### Task 3: Implement the two Mercado Pago checkout paths

**Files:**
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/functions/create-checkout/index.ts`
- Test: `supabase/functions/_shared/mercado_pago_test.ts`

**Interfaces:**
- Monthly: create a pending Mercado Pago subscription checkout with one-month frequency, BRL 19.90, credit-card payment configuration, the order external reference, and a HTTPS return URL.
- Annual: create a Checkout Pro preference with BRL 159.90, up to twelve installments, and no recurring configuration.
- Both paths return a trusted HTTPS provider checkout URL and an internal order id.

- [ ] **Step 1: Write failing provider-adapter tests** for endpoint, body, billing mode, return URL, and rejection of an untrusted response URL.
- [ ] **Step 2: Run the Deno adapter tests** and verify the monthly case fails with the current `/checkout/preferences` implementation.
- [ ] **Step 3: Implement separate provider calls** and strict response validation, keeping provider tokens server-only.
- [ ] **Step 4: Run the adapter tests and Deno type checks** and verify they pass.

### Task 4: Process recurring payment notifications safely

**Files:**
- Modify: `supabase/functions/mercado-pago-webhook/index.ts`
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/migrations/20260816_add_recurring_billing_orders.sql`
- Test: `supabase/functions/_shared/mercado_pago_test.ts`

**Interfaces:**
- Continue validating the Mercado Pago HMAC signature and freshness window.
- Accept `payment` notifications for initial and subsequent monthly invoices.
- Resolve later recurring payments through the stored subscription/external reference and apply the next 30-day entitlement period idempotently.
- Treat cancelled, paused, rejected, refunded, and charged-back subscriptions/payments as non-activating states and preserve an auditable event.

- [ ] **Step 1: Write failing tests** for a second approved monthly invoice, duplicate notification, cancelled subscription, and stale signature.
- [ ] **Step 2: Run focused tests** and verify the current single-provider-payment constraint fails the second invoice case.
- [ ] **Step 3: Implement the minimum schema/RPC/webhook changes** to support recurring invoices without weakening RLS or provider validation.
- [ ] **Step 4: Run focused Deno tests and the relevant SQL checks** without local Docker.

### Task 5: Align user-facing commercial copy and controls

**Files:**
- Modify: `src/landing/LandingPage.tsx`
- Modify: `src/components/CommercialAccess.tsx`
- Modify: `src/App.tsx`
- Test: existing landing/commercial component tests, plus focused tests where copy behavior is not covered.

**Interfaces:**
- Monthly card: “R$ 19,90/mês, cobrança recorrente no cartão” and a visible cancellation/support explanation.
- Annual: “R$ 159,90 por 12 meses, pagamento único, sem renovação automática”.
- Trial copy remains “7 dias grátis, sem cartão”.
- No CPF field is added to the app.

- [ ] **Step 1: Write failing component tests** for the monthly recurring label and annual non-recurring label.
- [ ] **Step 2: Run the focused component tests** and verify they fail against the current beta copy.
- [ ] **Step 3: Update the copy and checkout result labels** without changing access-gating rules.
- [ ] **Step 4: Run the focused component tests and inspect the pricing section at desktop and narrow widths.**

### Task 6: Production-readiness verification

**Files:**
- Modify only if necessary: `.github/workflows/release.yml`
- Review: `src-tauri/tauri.conf.json`, `src-tauri/tauri.preview.conf.json`, `supabase/functions/deno.json`

- [ ] Run `npm run lint`.
- [ ] Run `npm test -- --run`.
- [ ] Run `npm run build`.
- [ ] Run `cargo fmt --all -- --check`, `cargo test --locked --lib`, and `cargo clippy --locked --all-targets -- -D warnings`.
- [ ] Run Deno checks/tests using the configured non-local workflow; never start Docker or local Supabase.
- [ ] Verify the signed release workflow points to `felipecabraw/resumoselect-releases` and does not publish an unapproved live release.
- [ ] Only after external staging passes: enable billing in the external project, run a real end-to-end test, create the signed release, publish the landing, and begin the soft launch.
