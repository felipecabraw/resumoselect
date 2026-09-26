# Preparação da release comercial

Revisão em 26 de setembro de 2026. A candidata preparada é `0.5.3`; a tag
`v0.5.2` já existe e não deve ser reutilizada. A release pública `Latest` é
`v0.5.2`; o instalador x64, a assinatura `.sig` e `latest.json` estão presentes,
e o endpoint respondeu `200`. As consultas não encontraram a tag `v0.5.3` nos
repositórios remoto-fonte e de releases. O rascunho da candidata ainda não foi
criado; secrets e CI serão validados pelo workflow quando a tag for enviada.

O último registro de pagamentos, de 08/09/2026, informa que notificações reais
do Mercado Pago ainda eram rejeitadas pela validação HMAC (`HTTP 401`). O estado
remoto atual não foi consultado. Esta tarefa prepara a versão e os documentos;
não autoriza alteração de segredos, SMTP, Auth, Mercado Pago ou ativação de
cobrança, nem a promoção de uma release pública.

Validação local da candidata em 26/09/2026: `npm run validate` passou com 207
testes web e 78 testes Rust; lint, build, `cargo fmt` e Clippy também passaram.
`npm audit` encontrou zero vulnerabilidades e `verify:public` passou. As tarefas
Deno e pgTAP aguardam o CI remoto; Deno não está instalado nesta máquina.

## 1. Recuperar o projeto Supabase correto

O aplicativo aponta para `oembaepwgmpvonoxstdl`. Em 4 de agosto de 2026,
`felipecabraw@gmail.com` aceitou o convite de **Developer** da organização
proprietária. O CLI já lista o projeto, consulta migrações, Functions e banco
remoto. Não troque silenciosamente para outro projeto: isso separaria usuários,
licenças e a chave pública embutida.

O acesso foi recuperado em 04/08/2026, conforme o registro histórico. Antes de
qualquer implantação, reconfirme a sessão e o projeto vinculado e rode:

Os comandos de publicação abaixo são apenas referência operacional; eles não
foram executados nesta tarefa. Não aplique migrations nem faça deploy de
Functions sem autorização específica para essa publicação.

```powershell
npx supabase link --project-ref oembaepwgmpvonoxstdl
npx supabase db push --dry-run --linked
npx supabase db push --linked
npx supabase functions deploy start-trial activate-device issue-license create-checkout checkout-status mercado-pago-webhook --project-ref oembaepwgmpvonoxstdl --use-api --import-map supabase/functions/deno.json
```

Execute pgTAP em CI ou em outro runner externo autorizado — nunca nesta máquina
e sem Docker/WSL local — e consulte os advisors de segurança/desempenho antes de
continuar.

## 2. Homologar o Mercado Pago

Os passos abaixo descrevem uma homologação em sandbox. O último registro
interno informa configuração de produção, e não houve consulta remota nesta
revisão. Não substitua secrets nem altere o ambiente de produção durante a
preparação da release; qualquer mudança requer autorização explícita separada.

Crie a aplicação de pagamentos/assinaturas na conta vendedora e configure,
somente nos Secrets do Supabase:

- `MERCADO_PAGO_ACCESS_TOKEN`;
- `MERCADO_PAGO_PUBLIC_KEY`;
- `MERCADO_PAGO_WEBHOOK_SECRET`;
- `MERCADO_PAGO_ENVIRONMENT=test` durante a homologação;
- `MERCADO_PAGO_RETURN_BASE_URL` com o domínio HTTPS publicado;
- `MERCADO_PAGO_NOTIFICATION_URL` com a Edge Function pública;
- `MERCADO_PAGO_ENABLED=true` apenas durante a janela de teste controlado.

Não cole esses valores no chat, frontend, GitHub ou arquivos versionados.
Homologue mensal, anual, pendência, recusa, webhook repetido, estorno e
chargeback. O mensal deve criar uma assinatura recorrente de R$ 19,90 no
cartão; o anual deve criar uma preferência de pagamento único de R$ 159,90 por
12 meses, com no máximo 12 parcelas no cartão e sem renovação automática.
Configure também os tópicos de webhook `payment`,
`subscription_preapproval`, `subscription_preapproval_plan` e
`subscription_authorized_payment` quando o fluxo
de assinaturas estiver habilitado. Não confirme uma compra apenas pelo retorno
do navegador: o acesso só deve ser liberado pelo webhook validado.

## 3. Abrir o modo pago — exige autorização separada

Não execute a alteração SQL abaixo durante a preparação da release. O último
registro interno descreve cobrança de produção como ativa, mas não foi possível
reconferir a configuração remota nesta sessão. Faça primeiro uma consulta
somente leitura ao projeto correto; qualquer alteração de billing ou secrets
exige autorização explícita separada e a comprovação da homologação real.

Com as credenciais de produção e os testes aprovados, aplique em transação:

```sql
begin;

update commercial.launch_settings
set billing_enabled = true,
    free_access_enabled = false,
    founder_limit = 0,
    updated_at = clock_timestamp()
where singleton;

commit;
```

Defina `MERCADO_PAGO_ENVIRONMENT=production` e, por último,
`MERCADO_PAGO_ENABLED=true`. A conta confirmada
`felipecabraw@gmail.com` continua `owner`; licenças `founder` já concedidas não
são alteradas.

## 4. Criar e revisar o rascunho do instalador

Antes de enviar a tag, revise o estado atual da release e deixe o workflow
validar os secrets. A tag remota `v0.5.3` e os artefatos assinados ainda não
foram criados. O workflow exige `RELEASES_TOKEN` restrito ao
repositório público de releases, além das duas chaves de assinatura Tauri; ele
falha fechado se algum secret estiver ausente.

Depois de validar a candidata local e obter CI verde:

1. criar a tag `v0.5.3` no commit revisado e enviar a tag para disparar o
   workflow existente;
2. aguardar o workflow criar a release em rascunho com o setup NSIS, assinatura
   `.sig` e `latest.json`;
3. instalar o setup em uma conta Windows limpa e validar atualização a partir
   da versão pública realmente instalada;
4. revisar o rascunho e os documentos antes de qualquer publicação final.

Não publique como `Latest` nesta etapa. O canal integrado usa
`/releases/latest/download/latest.json`; promover a release torna o instalador
disponível às instalações existentes e deve ser uma ação separada, após os
portões de pagamento, operação e revisão legal/fiscal.

O aplicativo verifica atualizações ao iniciar e também sob demanda. Ao
encontrar uma versão, exibe o aviso e aguarda a confirmação do usuário antes
de baixar e instalar. Antes de instalar, salva alterações pendentes e cria um
backup de recuperação fora da pasta interna do aplicativo.

## 5. Aprovação para divulgação

Antes de enviar tráfego pago ou aceitar compradores reais, aprove os Termos de
Uso, Política de Privacidade, política de reembolso/cancelamento, obrigações
fiscais, suporte e tratamento de dados com profissionais habilitados.
