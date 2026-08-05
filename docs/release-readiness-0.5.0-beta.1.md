# Prontidão de release — 0.5.0-beta.1

Data da revisão: 04/08/2026

Alvo: Windows 10/11 x64

Repositório auditado: `felipecabraw/resumoselect`
Branch: `codex/commercial-licensing`

## Decisão

**Código candidato validado, publicação bloqueada por pré-requisitos externos.**

Não criar tag, não publicar release e não ativar pagamentos enquanto os
bloqueios listados neste documento permanecerem. O projeto
Uiag/controle de contratos não foi acessado nem alterado.

## Acesso comercial

- A posição histórica de cadastro é persistida no servidor, com índice único e
  `pg_advisory_xact_lock`.
- A conta do criador é excluída da contagem e permanece `owner`.
- A licença `founder` é permanente e não é convertida quando a cobrança liga.
- Exclusão de conta não reabre uma posição histórica.
- A abertura paga define `founder_limit = 0`, preserva licenças já concedidas e
  inicia um único trial de sete dias para novas contas elegíveis.
- Limite de dois dispositivos, licença offline assinada por até sete dias,
  proteção contra relógio local retrocedido e recuperação de sessão segura
  permanecem ativos.

## Mercado Pago

A fundação de Checkout Pro está pronta, porém desligada:

- dois controles independentes (`billing_enabled=false` e
  `MERCADO_PAGO_ENABLED=false`);
- preferências criadas somente no servidor para R$ 19,90/30 dias ou
  R$ 159,90/365 dias, com até 12 parcelas solicitadas no anual;
- checkout hospedado pelo Mercado Pago, sem coleta direta de cartão;
- assinatura `x-signature` HMAC-SHA256 verificada;
- ID do corpo comparado ao ID da URL;
- pagamento canônico consultado em `GET /v1/payments/{id}`;
- ambiente, referência, valor e BRL conferidos;
- eventos idempotentes e auditados;
- licença aplicada na mesma transação do evento aprovado;
- estorno e chargeback recalculam o acesso pago restante;
- retornos success/pending/failure nunca concedem licença.

Contratos: `docs/commercial-payment-contracts.md`.

Pré-requisitos externos restantes:

1. concluir onboarding do vendedor no Mercado Pago;
2. criar a aplicação de Checkout Pro e obter credenciais de teste;
3. registrar domínio HTTPS e publicar páginas de retorno;
4. configurar e simular o webhook no painel do Mercado Pago;
5. guardar token e segredo apenas nos Secrets do projeto ResumeSelect;
6. validar compra, recusa, pendência, estorno e chargeback em teste;
7. revisar termos, cancelamento, privacidade e obrigações fiscais;
8. somente então ligar cobrança, desligar acesso promocional e zerar novas
   concessões de fundador.

## DevTools

- `npm run tauri dev`: DevTools continuam disponíveis para desenvolvimento.
- Release oficial: `src-tauri/tauri.release.conf.json` define
  `devtools: false`.
- `Cargo.toml` não compila o recurso Tauri `devtools` no release.
- A janela de captura usa `.devtools(cfg!(debug_assertions))`.
- Capabilities negam o toggle interno e o frontend de produção bloqueia menu de
  contexto e atalhos comuns de inspeção.

Isso é endurecimento contra inspeção casual, **não uma fronteira de
segurança**. Um usuário com controle da máquina pode analisar o executável e os
assets distribuídos. Segredos e decisões de licença devem continuar no
servidor.

## Atualizador e GitHub

Implementado:

- verificação silenciosa não abre modal nem interrompe trabalho;
- indicador acessível próximo às Preferências;
- estados `checking`, `available`, `downloading`, `ready` e `error`;
- instalação somente após confirmação;
- flush e backup externo antes da instalação;
- reinício separado, somente quando o usuário escolher;
- endpoint HTTPS único, chave pública Minisign embutida e modo NSIS passivo;
- workflow cria somente rascunho e anexa setup, `.sig` e `latest.json`;
- workflow recusa execução de release sem tag correspondente.

Auditoria do GitHub:

- secrets `TAURI_SIGNING_PRIVATE_KEY` e
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` existem;
- ainda não existe release publicada no repositório público; por isso o
  endpoint `/releases/latest/download/latest.json` responde 404;
- o código permanece no repositório privado `felipecabraw/resumoselect`;
- o repositório público `felipecabraw/resumoselect-releases` foi criado
  exclusivamente para instaladores e metadados;
- o endpoint e o workflow apontam para esse canal público;
- o workflow exige `RELEASES_TOKEN` e publica somente um rascunho assinado.

Bloqueio restante: criar um token fine-grained restrito somente a
`felipecabraw/resumoselect-releases`, com `Contents: Read and write`, e salvá-lo
como `RELEASES_TOKEN` nos Secrets do repositório privado. Depois, gerar o novo
rascunho assinado e testar a atualização 0.4.0 → 0.5.0-beta.1 em instalação
limpa.

## Privacidade e segurança

- Documentos, imagens, histórico e preferências permanecem no SQLite local.
- Supabase armazena somente conta, acesso, dispositivos e emissões.
- Eventos de pagamento guardam hash do payload e dados comerciais mínimos; não
  armazenam cartão.
- Tabelas comerciais usam RLS forçada e privilégios explícitos.
- Funções que emitem licença ou aplicam pagamento são exclusivas de
  `service_role`, com `search_path` fixo.
- Chaves administrativas, Ed25519 e Mercado Pago não entram no frontend.
- Diagnóstico local não inclui conteúdo dos documentos nem caminho pessoal.
## Validação executada

- ESLint: passou.
- Vitest: passou.
- TypeScript/Vite: passou.
- Rustfmt: passou.
- Rust tests: 39 passaram.
- Clippy com `-D warnings`: passou.
- Build Tauri release otimizado: a tentativa local recompilou o binário, mas
  excedeu a janela de 10 minutos antes de regenerar o NSIS; o workflow de
  release deve concluir e produzir o artefato novo.
- Deno check: passou.
- Deno tests do licenciamento/pagamento: 16 passaram.
- pgTAP/Supabase em banco efêmero limpo no GitHub Actions: 99 passaram.
- Parser PostgreSQL em todas as migrações: passou.
- `npm audit`: zero vulnerabilidades após atualização das dependências.
- `cargo audit`: nenhuma vulnerabilidade bloqueante; permanecem avisos
  transitivos de manutenção e GTK no lock multiplataforma.
- Segredos: varredura não encontrou credencial real no diff.
- `git diff --check`: passou.

Validação ainda pendente:

- O Docker Desktop desta máquina não iniciou; por isso o pgTAP local precisa ser
  repetido no CI ou depois que o engine estiver funcional.
- O acesso Developer ao projeto `oembaepwgmpvonoxstdl` foi recuperado e aceito
  por `felipecabraw@gmail.com`. O CLI já consulta migrações, Functions e banco.
- A migração `20260804185147` e as três Functions de pagamento ainda não foram
  implantadas; isso deve ocorrer somente na etapa de homologação controlada.
- setup NSIS novo e atualização real entre versões. O build sem bundle passou,
  mas o artefato assinado novo deve nascer no GitHub Actions depois da decisão
  sobre o canal público.
- teste real do usuário antes da publicação final.

## Sequência segura para desbloquear

1. manter o pgTAP obrigatório no CI isolado;
2. configurar o secret fine-grained `RELEASES_TOKEN`;
3. confirmar o endpoint público e o workflow entre repositórios;
4. fazer commit e push somente após pgTAP;
5. criar tag `v0.5.0-beta.1`;
6. deixar o workflow criar um rascunho assinado;
7. instalar e testar em Windows limpo;
8. testar atualização a partir de 0.4.0 com documentos abertos;
9. solicitar aprovação real do criador;
10. somente depois publicar a release.
