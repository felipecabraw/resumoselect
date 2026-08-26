# Finish Mercado Pago Homologation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every payment-integration gap that can be corrected locally while preserving human-controlled Mercado Pago credentials, sandbox purchases, and production activation.

**Architecture:** Keep Mercado Pago as the provider. Use its pending-subscription flow for the monthly plan without requiring a cached provider plan ID, and extend the server-side adapter/webhook boundary to model payment, subscription, and authorized-invoice notifications without exposing secrets. Keep entitlement changes in the existing commercial SQL functions and align internal contracts with the recurring monthly/one-time annual catalog.

**Tech Stack:** TypeScript/Deno Edge Functions, Supabase PostgreSQL migrations and pgTAP, Vitest, Mercado Pago REST APIs.

**Spec:** `docs/commercial-payment-contracts.md`

## Global Constraints

- Use only Supabase project `oembaepwgmpvonoxstdl`.
- Do not use Docker, WSL, `supabase start`, `--local`, or `supabase test db`.
- Do not change secrets, SMTP, Auth, Mercado Pago production settings, or billing activation.
- Do not collect or store CPF in the application.
- Monthly is recurring card billing at R$ 19,90; annual is one-time access for 365 days at R$ 159,90.
- Verify TypeScript/Deno tests and production build before claiming completion.

---

### Task 1: Model all Mercado Pago notification identities

**Files:**
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/functions/_shared/mercado_pago_test.ts`

**Interfaces:**
- `parseNotification` accepts `payment`, `subscription_preapproval`, `subscription_authorized_payment`, and `subscription_preapproval_plan`.
- `fetchPayment` remains the canonical payment lookup.
- Add `fetchAuthorizedPayment` for `/authorized_payments/{id}` and normalize only the fields needed by the webhook boundary.

- [x] Write failing tests for the accepted notification types, rejected unknown types, and authorized-payment lookup response normalization.
- [x] Run the focused Deno test and confirm the new cases fail before implementation.
- [x] Implement the minimal notification union and authorized-payment adapter with strict numeric-ID and status validation.
- [x] Run the focused Deno test and confirm all cases pass.

### Task 2: Process subscription webhook events safely

**Files:**
- Modify: `supabase/functions/mercado-pago-webhook/index.ts`
- Modify: `supabase/functions/_shared/mercado_pago_test.ts`

**Interfaces:**
- Payment notifications continue through `fetchPayment` and `commercial.apply_mercado_pago_payment`.
- `subscription_authorized_payment` resolves its invoice through `fetchAuthorizedPayment`, then fetches the canonical payment before applying entitlement logic.
- `subscription_preapproval` and `subscription_preapproval_plan` are authenticated and acknowledged without granting access.

- [x] Extend focused adapter tests for payment, authorized-payment, preapproval, plan, malformed and unsupported webhook payloads.
- [x] Run the focused Deno test and confirm failures identify the missing notification model before implementation.
- [x] Implement event routing, preserving HMAC validation, environment checks, idempotency, and no-access-grant behavior for non-payment events.
- [x] Run the focused Deno test and verify the deployed webhook guard rejects an unsigned notification without granting access.

### Task 3: Align contracts and homologation checklist

**Files:**
- Modify: `docs/commercial-payment-contracts.md`
- Modify: `docs/mercado-pago-homologation-checklist.md`
- Modify: `supabase/README.md`

**Interfaces:**
- Documentation consistently describes monthly recurring card billing and annual one-time access.
- Webhook documentation lists payment, subscription preapproval, authorized payment, and plan events.
- Production activation remains a separate, explicit final step.

- [x] Search all payment docs for contradictory “monthly prepaid/no renewal” language.
- [x] Replace stale language with the current recurring catalog and event contract.
- [x] Add a clear human-only checklist item for seller/buyer test accounts, test cards, webhook delivery, cancellation, refund, and chargeback.
- [x] Review the diff for secrets, production activation commands, or unsupported provider claims.

### Task 4: Verify local implementation and remote read-only state

**Files:**
- No production file creation beyond Tasks 1–3.

- [x] Run focused Deno/Vitest tests and the production build.
- [x] Run `npx supabase db push --dry-run --linked` only as a read-only check after confirming the linked project.
- [x] Read the remote migration list, Edge Function list, launch settings, and security/performance advisors for `oembaepwgmpvonoxstdl`.
- [x] Report remaining blockers: authenticated sandbox purchase and any Mercado Pago dashboard action.
