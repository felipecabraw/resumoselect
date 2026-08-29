# ResumeSelect production readiness implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir e verificar tudo que pode ser preparado localmente antes da abertura comercial, preservando os limites humanos e os sons atuais.

**Architecture:** Manter a separação entre aplicação Windows local, portal Vercel, Supabase remoto e repositório público de releases. Cada correção de código fica em uma tarefa com teste e revisão próprios; auditorias independentes não alteram o mesmo conjunto de arquivos em paralelo.

**Tech Stack:** React 19, TypeScript, Vite, Tauri 2, Rust, Supabase Edge Functions/Postgres, Mercado Pago SDK, GitHub Actions e Vercel.

**Spec:** `docs/superpowers/specs/2026-08-28-production-readiness-design.md`

## Global Constraints

- Não alterar os sons existentes nem desativar os atalhos ativos por padrão.
- Não enviar push, criar release pública, publicar site ou ativar cobrança.
- Não alterar secrets, SMTP, Auth, Mercado Pago ou configurações remotas sem intervenção autorizada do proprietário.
- Não usar Docker, WSL, `supabase start`, comandos Supabase `--local` ou `supabase test db` nesta máquina.
- Nunca registrar ou expor tokens, chaves privadas, dados de cartão ou conteúdo dos documentos.
- Documentos, imagens, OCR e backups continuam locais no Windows.
- Cada correção de código precisa de teste regressivo, saída observável e revisão independente.

---

### Task 1: Modernize the pixel conversion for the GitHub Clippy runner

**Files:**
- Modify: `src-tauri/src/lib.rs` in `convert_gdi_bgrx_to_rgba`
- Test: existing `converts_gdi_pixels_without_changing_the_original_rgb_values` coverage in `src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: the existing BGRX-to-RGBA conversion contract.
- Produces: identical byte conversion with no `clippy::chunks_exact_to_as_chunks` error on current stable Rust.

- [ ] **Step 1: Write or strengthen the failing compatibility test**

  Preserve the existing test's exact expected bytes and add a non-multiple-of-four input assertion proving the remainder behavior remains unchanged.

- [ ] **Step 2: Run the focused Rust test and reproduce the lint when available**

  Run `cargo test --locked --manifest-path src-tauri/Cargo.toml converts_gdi_pixels_without_changing_the_original_rgb_values` and `cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings`.

- [ ] **Step 3: Replace only the constant-size iteration idiom**

  Use the stable `as_chunks_mut::<4>().0` view while preserving the byte swaps, alpha assignment, and ignored remainder.

- [ ] **Step 4: Run the focused test and full Rust validation**

  Run the focused test, `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, and the full clippy command again.

- [ ] **Step 5: Commit**

  Commit only the source/test change with message `fix: keep pixel conversion compatible with stable clippy`.

### Task 2: Add password recovery to desktop and web authentication

**Files:**
- Create: `src/lib/authRecovery.ts`
- Modify: `src/lib/commercialAccess.ts`
- Modify: `src/components/CommercialAccess.tsx`
- Modify: `src/web/WebAuthCard.tsx`
- Modify: `src/web/WebPortal.tsx`
- Modify: `src/App.tsx` only where the shared commercial access callbacks are wired
- Modify: `src/lib/googleAuth.ts` only if the existing PKCE callback must distinguish recovery from Google
- Test: `src/lib/commercialAccess.test.ts`
- Test: `src/components/CommercialAccess.test.tsx`
- Test: `src/web/WebCheckout.test.tsx` or a focused web auth test beside the affected component

**Interfaces:**
- Consumes: the existing Supabase PKCE client and `/auth/callback` route.
- Produces: request-reset, recovery-callback and update-password behavior with friendly errors and no token persistence outside Supabase.

- [ ] **Step 1: Write failing tests**

  Cover `resetPasswordForEmail` with the stable callback URL, a recovery callback that exchanges the code once, password update validation, and the visible “Esqueci minha senha”/new-password states for desktop and web.

- [ ] **Step 2: Run only those tests and verify the expected failures**

  Run `npx vitest run src/lib/commercialAccess.test.ts src/components/CommercialAccess.test.tsx` and the focused web auth test.

- [ ] **Step 3: Implement the smallest shared controller/API**

  Add typed methods for requesting recovery and updating the password. Keep Supabase as the only token/session authority, preserve PKCE, and use `/auth/callback` as the HTTPS recovery redirect.

- [ ] **Step 4: Implement the two UI states**

  Add a reset-request form from sign-in and a recovery form requiring two matching passwords. Keep account creation, six-digit confirmation and Google behavior unchanged.

- [ ] **Step 5: Run focused and full frontend validation**

  Run the focused tests, `npx vitest run --pool forks --poolOptions.forks.singleFork`, `npm run lint`, and `npm run build`.

- [ ] **Step 6: Commit**

  Commit only the recovery flow with message `feat: add account password recovery`.

### Task 3: Reconcile factual production-readiness documentation

**Files:**
- Create: `docs/production-readiness-current.md`
- Modify: `RELEASE_CHECKLIST.md` only to add a dated evidence section without falsely checking external gates
- Modify: `docs/production-activation.md` only where current local evidence or version references are stale
- Modify: `README.md` only where the local beta/release instructions contradict the current workflow

**Interfaces:**
- Consumes: current GitHub, Vercel, Supabase, release-repository and local validation evidence.
- Produces: a factual handoff separating completed local work from human-only production gates.

- [ ] **Step 1: Write the report from current read-only evidence**

  Record the current branch/commit, PR and CI status, Vercel status, release-repository version, Supabase migration/function status, launch flags, advisor findings, and exact pending human gates. Do not include secret values.

- [ ] **Step 2: Validate every claim against the current systems**

  Use `git status --short --branch`, `gh pr view 1`, `gh pr checks 1`, `gh release list --repo felipecabraw/resumoselect-releases`, `npx supabase migration list --linked --project-ref oembaepwgmpvonoxstdl`, and the read-only Supabase advisor queries. Do not run local Supabase database commands.

- [ ] **Step 3: Align only factual repository documentation**

  Preserve the explicit statement that checkout homologation, legal approval, production credentials, release publication and hardware testing are pending.

- [ ] **Step 4: Run documentation hygiene checks**

  Run `git diff --check` and the existing version check. Do not stage generated installers or pre-existing untracked directories.

- [ ] **Step 5: Commit**

  Commit the report and factual documentation with message `docs: record current production readiness`.

### Task 4: Audit and harden the native audio runtime

**Files:**
- Modify only if a real bug is found: `src-tauri/src/audio_runtime.rs`, `src-tauri/src/lib.rs`
- Test: the corresponding native audio unit tests

**Interfaces:**
- Consumes: the persistent shared stream, output identity polling and generation guard already implemented.
- Produces: no regression in existing profiles, shortcut lifecycle, output switching, queueing or shutdown.

- [ ] **Step 1: Read the audio runtime and all related tests**
- [ ] **Step 2: Form one evidence-backed hypothesis for each suspected defect**
- [ ] **Step 3: Add a failing regression test before any production change**
- [ ] **Step 4: Implement only the minimal fix, preserving all sound profiles**
- [ ] **Step 5: Run focused Rust tests, full Rust tests, fmt and clippy**
- [ ] **Step 6: Commit only if a fix was required**

### Task 5: Audit commercial access, payments and web portal integration

**Files:**
- Modify only if a reproducible local bug is found: `src/lib/commercialAccess.ts`, `src/lib/payments.ts`, `src/lib/subscriptions.ts`, `src/App.tsx`, `src/web/WebPortal.tsx`, `src/web/WebCheckout.tsx`, related tests
- Test: the affected existing Vitest suites

**Interfaces:**
- Consumes: the existing Supabase functions and server-side payment contracts.
- Produces: consistent session, entitlement, checkout, pending-payment, cancellation and reactivation behavior without claiming payment homologation.

- [ ] **Step 1: Audit data flow from sign-in through entitlement and checkout**
- [ ] **Step 2: Add failing tests for any reproducible defect**
- [ ] **Step 3: Apply minimal tested fixes**
- [ ] **Step 4: Run all affected tests and frontend build**
- [ ] **Step 5: Commit only if a fix was required**

### Task 6: Audit updater, release workflow and Windows packaging

**Files:**
- Modify only if a reproducible local bug is found: `src/lib/updater.ts`, `src/lib/updaterConfig.test.ts`, `.github/workflows/beta-installer.yml`, `.github/workflows/release.yml`, `src-tauri/tauri.conf.json`, `README.md`
- Test: updater and release configuration tests plus workflow/config inspection

**Interfaces:**
- Consumes: the separate public release repository and Tauri signing configuration.
- Produces: a release path that can generate draft signed artifacts without publishing them during this run.

- [ ] **Step 1: Audit version, tag, signing, updater endpoint, preview and release config**
- [ ] **Step 2: Add a failing configuration test for any reproducible defect**
- [ ] **Step 3: Apply the smallest fix**
- [ ] **Step 4: Run tests, version check and config validation**
- [ ] **Step 5: Commit only if a fix was required**

### Task 7: Audit landing page and conversion safety

**Files:**
- Modify only if a reproducible local bug or misleading factual statement is found: `src/landing/LandingPage.tsx`, `src/landing/landing.css`, `src/web/web.css`, `src/web/WebPortal.tsx`, related tests
- Test: landing/web route and component tests

**Interfaces:**
- Consumes: the existing public beta messaging and account portal.
- Produces: accessible, truthful beta copy and working links without enabling unhomologated paid traffic.

- [ ] **Step 1: Audit all CTA, plan, download, legal and accessibility paths**
- [ ] **Step 2: Add failing tests for each reproducible local defect**
- [ ] **Step 3: Apply minimal fixes while keeping “checkout em homologação” until external approval**
- [ ] **Step 4: Run focused tests, full Vitest, lint and build**
- [ ] **Step 5: Commit only if a fix was required**

### Task 8: Audit Supabase migrations and Edge Function security locally

**Files:**
- Modify only if a reproducible local defect is found: `supabase/functions/**`, `supabase/migrations/**`, `supabase/functions/deno.json`, related tests
- Test: `supabase/functions/_shared/*_test.ts` and migration/pgTAP files as available through CI-compatible external execution

**Interfaces:**
- Consumes: the already deployed external project `oembaepwgmpvonoxstdl` and current local migrations/functions.
- Produces: reviewed local security posture; no remote DDL or function deployment in this run.

- [ ] **Step 1: Compare local and remote migrations/functions read-only**
- [ ] **Step 2: Review SECURITY DEFINER, auth.uid checks, RLS, webhook signature and idempotency paths**
- [ ] **Step 3: Add failing local tests for any reproducible defect**
- [ ] **Step 4: Apply minimal local fix and run Deno checks/tests**
- [ ] **Step 5: Record advisor warnings and human-only deployment gates**
- [ ] **Step 6: Commit only if a fix was required**

### Task 9: Run final verification and generate a local test setup

**Files:**
- Verify: `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`
- Produce locally: `src-tauri/target/release/bundle/nsis/ResumoSelect_0.5.0-beta.10_x64-setup.exe`
- Create: `docs/production-readiness-final.md`

**Interfaces:**
- Consumes: all reviewed local fixes from Tasks 1–8.
- Produces: a fresh pt-BR preview setup, full verification evidence and a concise human-gate handoff.

- [ ] **Step 1: Run the complete local validation**

  Run `npm run version:check`, `npm run lint`, `npx vitest run --pool forks --poolOptions.forks.singleFork`, `npm run build`, `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, `cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings`, `npm audit --audit-level=low`, `cargo audit --file src-tauri/Cargo.lock`, and `git diff --check`.

- [ ] **Step 2: Generate the preview setup**

  Run `npm run tauri:build:preview`, keeping `createUpdaterArtifacts: false`, PortugueseBR and no language selector.

- [ ] **Step 3: Verify artifact identity**

  Record path, byte length, timestamp, SHA-256 and the fact that the timestamp is after the final local code commit. Never stage the generated installer.

- [ ] **Step 4: Write the final handoff**

  Include only external actions requiring the owner: fix/confirm any GitHub CI status, push/merge choice, SMTP and Google provider setup, Mercado Pago test and production credentials, launch flags, release publication, legal/fiscal approval, and physical audio/payment tests.

- [ ] **Step 5: Commit the final report only**

  Commit `docs/production-readiness-final.md` if it contains no secret and accurately separates verified and pending items.

### Task 10: Whole-branch @superpowers review and final handoff

**Files:**
- Verify: all files changed by this plan and the progress ledger.
- Create: `.superpowers/sdd/2026-08-28-production-readiness/progress.md`

**Interfaces:**
- Consumes: all task reports, reviews, test output and human-gate evidence.
- Produces: final whole-branch review, one bounded fix wave if required, and the handoff for tomorrow at 08:00.

- [ ] **Step 1: Run the whole-branch review package from the merge base**
- [ ] **Step 2: Dispatch the final reviewer on the most capable available model**
- [ ] **Step 3: Fix Critical/Important findings through one reviewed fix wave**
- [ ] **Step 4: Run fresh verification after the final fix**
- [ ] **Step 5: Preserve all unresolved human-only gates in the final handoff**
