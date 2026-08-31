# Ativação da primeira beta comercial

Estado verificado em 4 de agosto de 2026. Este roteiro deve ser executado na
ordem. Não publique a beta enquanto um item obrigatório estiver pendente.

Consulta atualizada em 29 de agosto de 2026: o projeto remoto continua sendo o
mesmo, as migrations estão alinhadas e as Functions comerciais estão ativas.
O repositório público de releases já possui até a `v0.5.0-beta.7`, mas a beta.10
local ainda não foi publicada. O checkout, as credenciais de produção, a
aprovação legal/fiscal e a matriz física de áudio permanecem pendentes.

## 1. Recuperar o projeto Supabase correto

O aplicativo aponta para `oembaepwgmpvonoxstdl`. Em 4 de agosto de 2026,
`felipecabraw@gmail.com` aceitou o convite de **Developer** da organização
proprietária. O CLI já lista o projeto, consulta migrações, Functions e banco
remoto. Não troque silenciosamente para outro projeto: isso separaria usuários,
licenças e a chave pública embutida.

O acesso foi recuperado. Antes de implantar:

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

## 3. Abrir o modo pago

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

## 4. Publicar instalador e atualizador

O repositório público `felipecabraw/resumoselect-releases` existe e atualmente
tem como versão mais recente a `v0.5.0-beta.7`. No repositório privado, confirme
o secret `RELEASES_TOKEN` com
um token fine-grained restrito ao repositório público e permissão
`Contents: Read and write`.

Depois de aprovar código, termos e homologação:

1. envie a tag correspondente à versão aprovada no branch, atualmente
   `v0.5.0-beta.10`;
2. aguarde o workflow criar o rascunho assinado;
3. teste o setup e a atualização a partir da versão anterior;
4. publique a release sem marcá-la como prerelease, pois o canal usa
   `/releases/latest/download/latest.json`;
5. confirme que o endpoint `latest.json` responde 200 antes de divulgar.

O aplicativo verifica atualizações ao iniciar e também sob demanda. Ao
encontrar uma versão, exibe o aviso e aguarda a confirmação do usuário antes
de baixar e instalar. Antes de instalar, salva alterações pendentes e cria um
backup de recuperação fora da pasta interna do aplicativo.

## 5. Aprovação para divulgação

Antes de enviar tráfego pago ou aceitar compradores reais, aprove os Termos de
Uso, Política de Privacidade, política de reembolso/cancelamento, obrigações
fiscais, suporte e tratamento de dados com profissionais habilitados.
