# Fundação comercial do ResumoSelect

Este diretório contém a fundação de acesso do ResumoSelect Pro. Os documentos
do usuário continuam armazenados exclusivamente no SQLite local; o Supabase
guarda apenas nome e e-mail da conta, trial, licença e dispositivos. O cadastro
não solicita nem persiste CPF.

## Projeto remoto

- nome: `ResumeSelect`
- organização: `felipecabraw@hotmail.com's Org`
- região: Norte da Virgínia (`us-east-1`)
- referência: `oembaepwgmpvonoxstdl`

Este projeto é independente. Nunca use nestes comandos a referência do projeto
Uiag/controle de contratos.

## Regra operacional obrigatória

Este repositório usa **somente o Supabase externo**. Não instale ou use Docker
ou WSL para este projeto e não execute `supabase start`, comandos com `--local`,
`supabase db reset --local` ou `supabase test db` nesta máquina.

Para migrations, confirme primeiro o projeto vinculado e faça a simulação:

```sh
npx supabase migration list --linked
npx supabase db push --dry-run --linked
```

Após uma publicação autorizada, valide a migration remota, o catálogo SQL e os
consultores de segurança e desempenho pelo Supabase remoto. Os cenários pgTAP
devem rodar apenas em CI ou em um ambiente externo dedicado que possua seu
próprio executor; nunca no computador local.

## Regras implementadas

- dois controles independentes para ativação segura da cobrança;
- preservação das licenças vitalícias `founder` já concedidas, sem novas
  concessões na abertura paga (`founder_limit = 0`);
- trial único de sete dias, iniciado pelo relógio do servidor;
- plano mensal de R$ 19,90/30 dias e anual de R$ 159,90/365 dias, este com até
  12 parcelas solicitadas ao Checkout Pro;
- até dois dispositivos ativos por conta;
- licença offline assinada por no máximo sete dias;
- emissão idempotente por `requestId`;
- proprietário vitalício somente para o e-mail confirmado
  `felipecabraw@gmail.com`;
- RLS forçada em todas as tabelas e escrita somente por funções protegidas;
- Edge Functions autenticadas com JWT e operações vinculadas a `auth.uid()`;
- chave Ed25519 privada armazenada somente nos Secrets do Supabase.

## Funções publicadas

- `start-trial`
- `activate-device`
- `issue-license`
- `create-checkout`
- `checkout-status`
- `mercado-pago-webhook`

O schema `commercial` é exposto ao PostgREST de forma explícita, mas usuários
anônimos não possuem `USAGE` nem `EXECUTE`. Usuários autenticados conseguem
consultar somente os próprios registros e executar as três rotinas vinculadas
à própria identidade.

## Validação

Pré-requisito local: Node.js 22+. A validação do banco é feita somente no
Supabase externo.

```sh
npm test
npx supabase db push --dry-run --linked
deno task --config supabase/functions/deno.json check
deno task --config supabase/functions/deno.json test
```

Depois de qualquer alteração DDL autorizada, execute novamente os consultores
de segurança e desempenho do Supabase e confira as políticas/RLS no catálogo
SQL remoto.

Para publicar as funções usando o bundler remoto:

```sh
npx supabase functions deploy start-trial activate-device issue-license \
  create-checkout checkout-status mercado-pago-webhook \
  --project-ref oembaepwgmpvonoxstdl \
  --use-api \
  --import-map supabase/functions/deno.json
```

Nunca grave chaves privadas, chaves secretas ou `service_role` no repositório
ou no executável Tauri. A chave publicável do projeto e a chave pública de
verificação da licença podem ser distribuídas no aplicativo.

## Confirmação de e-mail

O aplicativo confirma novos cadastros com um código de seis dígitos, sem abrir
links no navegador. O Supabase continua responsável por emitir e validar o
código; a entrega deve usar o SMTP transacional da Brevo.

Configuração recomendada em Authentication > Emails > SMTP Settings:

- host: `smtp-relay.brevo.com`;
- porta: `587`;
- usuário e senha: credenciais SMTP criadas na conta Brevo;
- remetente: endereço validado na Brevo;
- nome do remetente: `ResumoSelect`;
- limite inicial: até 300 mensagens por dia no plano gratuito.

Depois de ativar o SMTP, copie o assunto e o HTML de
`supabase/templates/confirmation.html` para o modelo **Confirm sign up** do
projeto hospedado. Desative rastreamento de links no provedor, pois a
confirmação utiliza somente `{{ .Token }}`.

As credenciais SMTP são segredos de infraestrutura: configure-as apenas no
painel do projeto `ResumeSelect`. Nunca as coloque em `.env` do frontend,
no GitHub público ou no executável.

A integração do Mercado Pago está implementada, com mensal recorrente e anual
de pagamento único, mas a abertura comercial continua condicionada à
homologação autenticada. Os secrets não entram no repositório e a criação de
checkout depende dos controles comerciais do projeto. Os contratos das Edge
Functions, os tipos de webhook e a lista de ativação estão em
`docs/commercial-payment-contracts.md`.

## Controle da fase de lançamento

Os clientes não podem ler nem alterar a configuração comercial. Para consultar
o estado atual usando uma sessão administrativa:

```sql
select billing_enabled, free_access_enabled, founder_limit
from commercial.launch_settings
where singleton;
```

Quando chegar o momento de iniciar a etapa paga, a mudança deve ser feita em
uma migração revisada. Nunca exponha esse `UPDATE` ao aplicativo:

```sql
update commercial.launch_settings
set billing_enabled = true,
    free_access_enabled = false,
    founder_limit = 0,
    updated_at = clock_timestamp()
where singleton;
```

Essa alteração inicia o trial dos usuários não fundadores no próximo acesso.
Licenças `owner` e `founder` nunca são convertidas, expiradas ou cobradas.
