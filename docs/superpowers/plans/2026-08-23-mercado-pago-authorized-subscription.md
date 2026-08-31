# Mercado Pago Authorized Subscription Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar uma assinatura mensal autorizada, validar a primeira cobrança antes de liberar acesso e redesenhar a experiência de pagamento com estado independente por plano.

**Architecture:** `create-checkout` terá duas fases para o mensal: criação da intenção autenticada e autorização com token efêmero do cartão. O SDK oficial tokeniza o cartão no WebView; o Supabase cria `/preapproval` como `authorized`, persiste somente o identificador da assinatura e continua concedendo acesso exclusivamente a pagamentos `approved`.

**Tech Stack:** React 19, TypeScript, CSS, MercadoPago.js/SDK React, Tauri 2, Supabase Edge Functions, PostgreSQL e Deno tests.

**Spec:** `docs/superpowers/specs/2026-08-23-mercado-pago-authorized-subscription-design.md`

## Global Constraints

- Usar exclusivamente o projeto Supabase `oembaepwgmpvonoxstdl`.
- Não usar Docker, WSL ou Supabase local.
- Preservar todas as alterações não relacionadas existentes no worktree.
- Não persistir nem registrar `card_token_id`.
- Somente pagamento canônico `approved` concede acesso.
- O botão em processamento deve ser somente o plano selecionado.
- Nenhuma tela pode criar overflow horizontal.

---

### Task 1: Contrato de entrada e corpo de assinatura autorizada

**Files:**
- Modify: `supabase/functions/_shared/input.ts`
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/functions/_shared/mercado_pago_test.ts`
- Create: `supabase/functions/_shared/input_test.ts`

**Interfaces:**
- Produces: `parseCheckoutInput(value): { requestId; plan; cardTokenId: string | null }`
- Produces: `buildSubscriptionBody(order, payerEmail, config, cardTokenId)` com `status: 'authorized'`
- Produces: `createSubscription(order, payerEmail, config, cardTokenId)` com `{ id, status }`

- [ ] **Step 1: Write failing tests** para rejeitar token inválido, aceitar token válido, exigir token no mensal autorizado, incluir `card_token_id`, `status: authorized` e `X-Idempotency-Key`.
- [ ] **Step 2: Run tests and verify RED** com `deno test --allow-env supabase/functions/_shared/input_test.ts supabase/functions/_shared/mercado_pago_test.ts`.
- [ ] **Step 3: Implement minimal parsing and provider request** sem retornar ou registrar o token.
- [ ] **Step 4: Run tests and verify GREEN** com o mesmo comando.

### Task 2: Intenção mensal e autorização em duas fases

**Files:**
- Modify: `supabase/functions/create-checkout/index.ts`
- Create: `supabase/functions/create-checkout/index_test.ts`
- Modify: `supabase/functions/_shared/mercado_pago.ts`
- Modify: `supabase/.env.example`
- Modify: `supabase/README.md`

**Interfaces:**
- Monthly intent response: `{ order_id, checkout_type: 'card', public_key, environment, status: 'card_required' }`
- Monthly authorization response: `{ order_id, checkout_id, checkout_type: 'subscription', status: 'payment_pending' }`
- Annual response remains hosted Checkout Pro.

- [ ] **Step 1: Write failing tests** para a resposta de intenção sem chamada ao provedor e para a autorização com token.
- [ ] **Step 2: Run tests and verify RED** com `deno test --allow-env supabase/functions/create-checkout/index_test.ts`.
- [ ] **Step 3: Add `MERCADO_PAGO_PUBLIC_KEY` to validated configuration** e implementar as duas fases no handler.
- [ ] **Step 4: Run tests and verify GREEN**.

### Task 3: Persistência segura da assinatura autorizada

**Files:**
- Create: `supabase/migrations/20260823123000_attach_authorized_subscription.sql`
- Modify: `supabase/tests/commercial_recurring_billing_test.sql`

**Interfaces:**
- Produces RPC `commercial.attach_authorized_subscription(uuid, uuid, text)`.
- RPC changes an existing recurring order from `created` to `pending`, stores `provider_subscription_id`, leaves `checkout_url` null and writes an audit event.

- [ ] **Step 1: Add pgTAP assertions** para estado `pending`, assinatura persistida, URL nula, usuário incorreto rejeitado e repetição idempotente.
- [ ] **Step 2: Write the migration** com privilégios somente para `service_role`.
- [ ] **Step 3: Verify target and dry-run** com `npx supabase link --project-ref oembaepwgmpvonoxstdl` e `npx supabase db push --dry-run --linked`.
- [ ] **Step 4: Apply authorized migration** com `npx supabase db push --linked` após conferir que somente a migration esperada será enviada.
- [ ] **Step 5: Validate remote catalog and advisors** pelo Supabase.

### Task 4: Cliente de pagamentos e tokenização

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src/lib/payments.ts`
- Modify: `src/lib/payments.test.ts`
- Create: `src/components/MonthlyCardCheckout.tsx`
- Create: `src/components/MonthlyCardCheckout.test.tsx`

**Interfaces:**
- Produces `PaymentService.prepareMonthly(requestId)`.
- Produces `PaymentService.authorizeMonthly(requestId, cardTokenId)`.
- Produces `MonthlyCardCheckout` que recebe public key, callbacks e desmonta o Brick no cleanup.

- [ ] **Step 1: Install official SDK** com `npm install @mercadopago/sdk-react`.
- [ ] **Step 2: Write failing client tests** para intent, authorization e validação das respostas.
- [ ] **Step 3: Run RED** com um único worker Vitest.
- [ ] **Step 4: Implement PaymentService methods** e manter anual compatível.
- [ ] **Step 5: Write failing component tests** para submit, erro e cleanup.
- [ ] **Step 6: Implement isolated card component** sem armazenar dados sensíveis.
- [ ] **Step 7: Run GREEN** para os testes focados.

### Task 5: Estado independente e novo layout comercial

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/components/CommercialAccess.tsx`
- Modify: `src/components/CommercialAccess.test.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Replaces boolean checkout state with `{ plan, phase, message }`.
- `CommercialAccess` receives the explicit checkout state and monthly intent.

- [ ] **Step 1: Write failing UI tests** provando que apenas mensal processa ao clicar mensal, apenas anual processa ao clicar anual e cada mensagem corresponde ao estado.
- [ ] **Step 2: Run RED** com Vitest em um fork worker.
- [ ] **Step 3: Implement state machine in App** para `preparing`, `collecting_card`, `authorizing`, `payment_pending`, `approved`, `rejected` e `error`.
- [ ] **Step 4: Implement the premium plan/payment layout** com expansão mensal, hierarquia visual, acessibilidade e sem overflow.
- [ ] **Step 5: Run GREEN** e revisar interação por teclado.

### Task 6: CSP e segurança do WebView

**Files:**
- Modify: `src-tauri/tauri.conf.json`
- Modify: `src-tauri/tauri.release.conf.json` se houver override de segurança.

**Interfaces:**
- Allows only documented Mercado Pago SDK, API and secure-field origins.

- [ ] **Step 1: Inspect actual SDK requests** no build de desenvolvimento.
- [ ] **Step 2: Add the smallest `script-src`, `connect-src` and `frame-src` allowlist** necessária.
- [ ] **Step 3: Run Tauri configuration/build validation** e confirmar que nenhuma diretiva ampla foi adicionada.

### Task 7: Implantação das funções e configuração remota

**Files:**
- Modify: `docs/mercado-pago-homologation-checklist.md`
- Modify: `docs/commercial-readiness.md`
- Modify: `docs/production-activation.md`

**Interfaces:**
- Deploys updated `create-checkout`, `checkout-status` and shared dependencies.

- [ ] **Step 1: Obtain the test Public Key** no painel autenticado do Mercado Pago.
- [ ] **Step 2: Configure `MERCADO_PAGO_PUBLIC_KEY`** no projeto remoto sem alterar Access Token ou Webhook Secret.
- [ ] **Step 3: Run Deno check and shared tests**.
- [ ] **Step 4: Deploy Edge Functions** para `oembaepwgmpvonoxstdl` com JWT correto.
- [ ] **Step 5: Confirm active versions and inspect logs**.

### Task 8: Verificação completa e instalador

**Files:**
- Modify: `package.json` e arquivos Tauri de versão somente se uma nova versão for necessária.
- Produce: instalador de preview na pasta `src-tauri/target/release/bundle`.

**Interfaces:**
- Produces a test installer and end-to-end evidence.

- [ ] **Step 1: Run frontend lint, focused tests and full build**.
- [ ] **Step 2: Run Rust formatting, tests and clippy**.
- [ ] **Step 3: Inspect payment dialog at narrow and wide widths** e eliminar overflow.
- [ ] **Step 4: Build preview installer** com `npm run tauri:build:preview`.
- [ ] **Step 5: Perform one test subscription** com as contas e cartão de teste.
- [ ] **Step 6: Wait/reconcile until the provider returns an approved first payment**.
- [ ] **Step 7: Confirm database evidence**: order approved, processed event and active entitlement.
- [ ] **Step 8: Report installer path and separate validated work from any provider delay**.
