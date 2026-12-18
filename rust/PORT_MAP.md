# Port map: resumoselect

3 of 24 units have a Rust port; no original changed since it was recorded.

| Stage | Done | Progress |
| --- | ---: | --- |
| Ported | 3 of 24 units | `███░░░░░░░░░░░░░░░░░` 13% |
| Recorded | 3 of 3 ports | `████████████████████` 100% |
| Matching the original | 3 of 3 ports | `████████████████████` 100% |
| Gate passed | 3 of 3 ports | `████████████████████` 100% |
| Switched on | 0 of 3 ports | `░░░░░░░░░░░░░░░░░░░░` 0% |

**Next:** `src/lib/authRecovery.ts` (gate passed): switch it on with `rust-anything enable rust/authrecovery-rs`. 2 more ports have a next step in the table below.

## Ports

| Unit | Crate | Status | Cases | Last diff | Last gate | Next step |
| --- | --- | --- | ---: | ---: | --- | --- |
| [`src/lib/authRecovery.ts`](../src/lib/authRecovery.ts) | [`rust/authrecovery-rs`](../rust/authrecovery-rs) | gate passed | 233 | 233/233 | passed | switch it on with `rust-anything enable rust/authrecovery-rs` |
| [`src/lib/textNormalization.ts`](../src/lib/textNormalization.ts) | [`rust/text-normalization-rs`](../rust/text-normalization-rs) | gate passed | 223 | 223/223 | passed | switch it on with `rust-anything enable rust/text-normalization-rs` |
| [`src/lib/webPortal.ts`](../src/lib/webPortal.ts) | [`rust/webportal-rs`](../rust/webportal-rs) | gate passed | 651 | 651/651 | passed | switch it on with `rust-anything enable rust/webportal-rs` |

## Not ported yet

In the order `analyze` suggests.

| Unit | Status | Lines | Exports | Readiness |
| --- | --- | ---: | ---: | ---: |
| [`scripts/`](../scripts/) | caution | 223 | 2 | 44 |
| [`supabase/functions/_shared/`](../supabase/functions/_shared/) | caution | 3882 | 62 | 0 |
| [`src/types.ts`](../src/types.ts) | ready | 74 | 0 | 98 |
| [`supabase/functions/cancel-subscription/`](../supabase/functions/cancel-subscription/) | ready | 101 | 0 | 92 |
| [`supabase/functions/create-checkout/`](../supabase/functions/create-checkout/) | ready | 99 | 0 | 92 |
| [`supabase/functions/process-payment/`](../supabase/functions/process-payment/) | ready | 119 | 0 | 91 |
| [`supabase/functions/prepare-web-checkout/`](../supabase/functions/prepare-web-checkout/) | ready | 53 | 0 | 96 |
| [`supabase/functions/resume-subscription/`](../supabase/functions/resume-subscription/) | ready | 80 | 0 | 89 |
| [`supabase/functions/payment-return/`](../supabase/functions/payment-return/) | ready | 31 | 0 | 100 |
| [`supabase/functions/activate-device/`](../supabase/functions/activate-device/) | ready | 28 | 0 | 97 |
| [`supabase/functions/checkout-status/`](../supabase/functions/checkout-status/) | ready | 194 | 0 | 83 |
| [`supabase/functions/issue-license/`](../supabase/functions/issue-license/) | ready | 31 | 0 | 97 |
| [`supabase/functions/mercado-pago-webhook/`](../supabase/functions/mercado-pago-webhook/) | ready | 166 | 0 | 86 |
| [`supabase/functions/subscription-status/`](../supabase/functions/subscription-status/) | ready | 172 | 0 | 83 |
| [`supabase/functions/start-trial/`](../supabase/functions/start-trial/) | ready | 22 | 0 | 98 |
| [`src/CaptureApp.tsx`](../src/CaptureApp.tsx) | keep | 37 | 1 | 90 |
| [`src/main.tsx`](../src/main.tsx) | keep | 42 | 0 | 89 |
| [`src/landing/`](../src/landing/) | keep | 1476 | 1 | 43 |
| [`src/components/`](../src/components/) | keep | 2971 | 16 | 0 |
| [`src/web/`](../src/web/) | keep | 1219 | 14 | 0 |
| [`src/App.tsx`](../src/App.tsx) | keep | 2619 | 0 | 0 |

6 of these units have no port on purpose (0 blocked, 6 kept in the original), so 15 units are left to port:

- `src/CaptureApp.tsx`: keep, UI code: keep in the original language
- `src/main.tsx`: keep, UI code: keep in the original language
- `src/landing/`: keep, UI code: keep in the original language
- `src/components/`: keep, UI code: keep in the original language
- `src/web/`: keep, UI code: keep in the original language
- `src/App.tsx`: keep, UI code: keep in the original language

## Port details

### `src/lib/authRecovery.ts` in `rust/authrecovery-rs`

- **Status:** gate passed
- **Next step:** switch it on with `rust-anything enable rust/authrecovery-rs`
- **Source:** [`src/lib/authRecovery.ts`](../src/lib/authRecovery.ts)
- **Crate:** [`rust/authrecovery-rs`](../rust/authrecovery-rs), TypeScript/JavaScript (`napi`): [`src/port.rs`](../rust/authrecovery-rs/src/port.rs), [`cases.jsonl`](../rust/authrecovery-rs/cases.jsonl), [`rust-anything.json`](../rust/authrecovery-rs/rust-anything.json)
- **Recording:** 233 cases, 36.5 KB
- **Original:** unchanged
- **Last diff:** 233/233 cases match, 2026-12-18
- **Last gate:** passed, 233/233 cases match, 2026-12-18
- **Speed:** not measured (`rust-anything report` measures it)
- **In Rust:** `validatePasswordChange`
- **Kept in the original:** -
- **Switched on:** no
- **Last change:** none

### `src/lib/textNormalization.ts` in `rust/text-normalization-rs`

- **Status:** gate passed
- **Next step:** switch it on with `rust-anything enable rust/text-normalization-rs`
- **Source:** [`src/lib/textNormalization.ts`](../src/lib/textNormalization.ts)
- **Crate:** [`rust/text-normalization-rs`](../rust/text-normalization-rs), TypeScript/JavaScript (`napi`): [`src/port.rs`](../rust/text-normalization-rs/src/port.rs), [`cases.jsonl`](../rust/text-normalization-rs/cases.jsonl), [`rust-anything.json`](../rust/text-normalization-rs/rust-anything.json)
- **Recording:** 223 cases, 20.1 KB
- **Original:** unchanged
- **Last diff:** 223/223 cases match, 2026-12-18
- **Last gate:** passed, 223/223 cases match, 2026-12-18
- **Speed:** not measured (`rust-anything report` measures it)
- **In Rust:** `normalizeTextFlow`
- **Kept in the original:** -
- **Switched on:** no
- **Last change:** none

### `src/lib/webPortal.ts` in `rust/webportal-rs`

- **Status:** gate passed
- **Next step:** switch it on with `rust-anything enable rust/webportal-rs`
- **Source:** [`src/lib/webPortal.ts`](../src/lib/webPortal.ts)
- **Crate:** [`rust/webportal-rs`](../rust/webportal-rs), TypeScript/JavaScript (`napi`): [`src/port.rs`](../rust/webportal-rs/src/port.rs), [`cases.jsonl`](../rust/webportal-rs/cases.jsonl), [`rust-anything.json`](../rust/webportal-rs/rust-anything.json)
- **Recording:** 651 cases, 55.1 KB
- **Original:** unchanged
- **Last diff:** 651/651 cases match, 2026-12-18
- **Last gate:** passed, 651/651 cases match, 2026-12-18
- **Speed:** not measured (`rust-anything report` measures it)
- **In Rust:** `resolveWebAppUrl`, `buildWebPortalUrl`, `buildWebAuthCallbackUrl`
- **Kept in the original:** -
- **Switched on:** no
- **Last change:** none

Regenerate with `rust-anything map --write`. Commit this file: when the original changes upstream, the next map marks every port whose recording it outdated.
