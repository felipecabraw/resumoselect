# Fundação comercial do ResumoSelect

Este diretório contém a fundação de acesso do ResumoSelect Pro. Os documentos
do usuário continuam armazenados exclusivamente no SQLite local; o Supabase
guarda apenas conta, trial, licença e dispositivos.

## Projeto remoto

- nome: `Resume Select Pro`
- região: São Paulo (`sa-east-1`)
- referência: `dpqafpvhsdhxauybmmfg`

Este projeto é independente. Nunca use nestes comandos a referência do projeto
Uiag/controle de contratos.

## Regras implementadas

- cobrança e pagamentos desativados por padrão durante o lançamento;
- licença vitalícia de fundador para os primeiros 50 cadastros elegíveis,
  calculados pela ordem de criação da conta no servidor;
- acesso gratuito de lançamento para os demais usuários enquanto a cobrança
  estiver desativada;
- trial único de sete dias, iniciado pelo relógio do servidor somente quando a
  cobrança for ativada;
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

O schema `commercial` é exposto ao PostgREST de forma explícita, mas usuários
anônimos não possuem `USAGE` nem `EXECUTE`. Usuários autenticados conseguem
consultar somente os próprios registros e executar as três rotinas vinculadas
à própria identidade.

## Validação

Pré-requisitos locais: Node.js 22+ e, para pgTAP local, Docker e Deno 2.

```sh
npm test
npx supabase db push --dry-run --linked
npx supabase test db --linked
deno task --config supabase/functions/deno.json check
deno task --config supabase/functions/deno.json test
```

Sem Docker, os cenários SQL podem ser executados no projeto de homologação
dentro de uma transação com `ROLLBACK`. Depois de qualquer alteração DDL,
execute novamente os consultores de segurança e desempenho do Supabase.

Para publicar as funções usando o bundler remoto:

```sh
npx supabase functions deploy start-trial activate-device issue-license \
  --project-ref dpqafpvhsdhxauybmmfg \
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
painel do projeto `Resume Select Pro`. Nunca as coloque em `.env` do frontend,
no GitHub público ou no executável.

A fundação do Mercado Pago está implementada, mas permanece desativada. Ela
não contém credenciais reais, não cria cobranças sem dois controles explícitos
e não foi publicada. Os contratos das Edge Functions, a validação do webhook e
a lista de ativação futura estão em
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
    updated_at = clock_timestamp()
where singleton;
```

Essa alteração inicia o trial dos usuários não fundadores no próximo acesso.
Licenças `owner` e `founder` nunca são convertidas, expiradas ou cobradas.
