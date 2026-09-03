# Portal web do ResumoSelect

O portal web usa o mesmo projeto Supabase do aplicativo (`oembaepwgmpvonoxstdl`) e o mesmo catálogo comercial. O bundle Vite renderiza a landing em `#/inicio` e as áreas autenticadas em `#/entrar`, `#/criar-conta`, `#/assinar` e `#/conta`.

Portal HTTPS atual: `https://resumoselect.vercel.app`.

## Publicação

1. Publique o conteúdo de `dist/` em um host estático com HTTPS.
2. Configure fallback de navegação para `index.html`; as rotas do portal usam hash e não exigem servidor de aplicação.
3. Defina `VITE_WEB_APP_URL` no build do instalador, apontando para a origem HTTPS do portal, por exemplo `https://seu-dominio.example`.
4. Mantenha `VITE_SUPABASE_PUBLISHABLE_KEY` como a chave pública do projeto. Nunca coloque Access Token do Mercado Pago ou chave secreta no Vite.

O botão “Gerenciar pagamentos no site” do app abre `VITE_WEB_APP_URL/#/conta`. Depois do pagamento no site, o app consulta o mesmo backend quando recupera o foco; não há troca de token entre os processos.

## CORS das Edge Functions

Inclua a origem final do portal no Secret `COMMERCIAL_ALLOWED_ORIGINS`, mantendo as origens Tauri e de desenvolvimento já usadas pelo aplicativo. Separe as origens por vírgula. Não use `*`.

## Google OAuth

1. No Google Auth Platform, crie um cliente OAuth do tipo Web application.
2. Em “Authorized JavaScript origins”, adicione a origem HTTPS do portal e, apenas durante o desenvolvimento, `http://localhost:1420`.
3. Em “Authorized redirect URIs”, use a URL de callback exibida na configuração do provedor Google do Supabase.
4. No provedor Google do projeto Supabase, ative o provider e informe o Client ID e o Client Secret diretamente no painel.
5. Na configuração de URLs do Supabase Auth, defina a Site URL como a origem do portal e adicione a mesma origem à lista de redirecionamentos permitidos.

O código usa `signInWithOAuth({ provider: 'google' })` com PKCE e retorna para `/#/auth/callback`. Uma conta Google nova é criada automaticamente pelo Supabase Auth; depois do callback, o portal chama `start-trial` e carrega o mesmo perfil comercial usado no Windows.

Para o aplicativo Tauri, permita também `http://tauri.localhost` e `https://tauri.localhost` na lista de redirecionamentos do Supabase. O app troca o código PKCE por sessão e grava a sessão no armazenamento nativo protegido.

## Mercado Pago

O pagamento no portal usa os Checkout Bricks oficiais:

- Card Payment Brick para a assinatura mensal recorrente;
- Payment Brick para o plano anual de pagamento único, processado pela Orders API.

Os Bricks exigem uma página HTTPS em produção. O frontend recebe somente a Public Key; o processamento usa as Edge Functions `prepare-web-checkout` e `process-payment`, com o Access Token mantido nos Secrets.

Durante a homologação, mantenha `MERCADO_PAGO_ENVIRONMENT=test` e `MERCADO_PAGO_ENABLED=true`. O mensal usa a API de assinaturas; o anual usa `POST /v1/orders` em modo automático. O webhook continua apontando para `mercado-pago-webhook` e é a fonte assíncrona de confirmação; o retorno do navegador nunca concede acesso sozinho.

Use sempre o par de `Public Key` e `Access Token` exibido em **Testes > Credenciais de teste** da mesma aplicação. Não misture uma credencial de produção com `MERCADO_PAGO_ENVIRONMENT=test`; o Mercado Pago rejeita a chamada antes de criar o pagamento. Em produção, o Payment Brick usa o e-mail confirmado da conta do portal; na homologação, usa o e-mail de comprador de teste configurado no servidor.

Para o fluxo anual via Orders API, mantenha `MERCADO_PAGO_TEST_PAYER_EMAIL` configurado durante a homologação. A licença continua vinculada à conta autenticada pelo `external_reference` interno, não ao e-mail do comprador de teste. Ative no painel do Mercado Pago o evento **Order (Mercado Pago)** para o webhook; **Pagamentos (legacy)** é mantido apenas para compatibilidade com o Checkout Pro legado e com as faturas de assinatura que usam a API antiga.

## Fluxo de teste

1. Acesse `/#/criar-conta` e crie uma conta com e-mail/senha ou use “Continuar com Google”.
2. Confirme que a conta aparece em `/#/conta` e que o teste de 7 dias foi iniciado.
3. Abra `/#/assinar?plan=monthly`, teste o Card Payment Brick e aguarde a confirmação da assinatura.
4. Abra `/#/assinar?plan=annual`, confira o Payment Brick, parcelas e identificação do pagador, sem usar dados pessoais em sandbox. A confirmação anual deve resultar em uma order processada e em um período de 365 dias.
5. Após aprovação, confirme a data de acesso no portal e no aplicativo Windows.
6. No app, use “Gerenciar pagamentos no site” e repita a consulta após voltar ao aplicativo.

## Limites atuais

- O domínio HTTPS, o Client ID/Secret do Google e o Secret de CORS precisam ser configurados pelo proprietário das respectivas contas.
- A cobrança real permanece separada da homologação; não habilite produção apenas por os testes locais passarem.
