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

- trial único de sete dias, iniciado pelo relógio do servidor;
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

Mercado Pago, webhooks, domínio e site comercial pertencem a uma etapa
posterior.
