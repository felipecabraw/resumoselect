# Contratos comerciais e de pagamento

Este documento é o contrato interno estável entre o aplicativo ResumoSelect,
as Edge Functions do projeto **ResumeSelect** e o site comercial. O projeto
Uiag/controle de contratos não faz parte desta arquitetura.

## Regra de acesso

- A conta confirmada do criador continua com licença `owner`.
- Licenças `founder` já concedidas continuam vitalícias, mas a abertura pública
  paga usa `founder_limit = 0` e não concede novas licenças promocionais.
- Novas contas elegíveis recebem um trial único de sete dias.
- O plano mensal libera 30 dias por R$ 19,90 (`1990` centavos).
- O plano anual libera 365 dias por R$ 159,90 (`15990` centavos) pelo Payment
  Brick e pela Orders API, com até 12 parcelas no cartão e sem renovação.
- Pix (`bank_transfer`) e boleto (`ticket`) são excluídos da preferência; o
  checkout oferece cartão e opções não excluíveis da conta Mercado Pago.
- O plano mensal é uma assinatura recorrente no cartão; cada pagamento
  aprovado libera um período mensal idempotente. O plano anual é um pagamento
  único por 365 dias, sem renovação automática.
- Quando um pagamento anual é aprovado para uma conta que possui uma assinatura
  mensal recorrente elegível, o servidor pausa automaticamente essa renovação
  mensal no Mercado Pago e sincroniza o estado. O período já pago não é
  reduzido, e o acesso anual permanece independente.
- Durante a homologação, `MERCADO_PAGO_TEST_PAYER_EMAIL` substitui o e-mail da
  conta do aplicativo no campo `payer_email`; em produção, o e-mail confirmado
  do cliente é usado normalmente.
- A assinatura mensal envia `MERCADO_PAGO_NOTIFICATION_URL` no próprio POST de
  criação. Para assinaturas, a URL informada durante a criação tem prioridade
  sobre uma configuração global do painel do Mercado Pago.
- O Payment Brick hospeda a coleta segura do meio de pagamento. O ResumoSelect
  nunca recebe número de cartão, CVV ou dados permanentes do cartão; recebe
  somente o token efêmero para a criação da order no servidor.

O limite dos fundadores não depende de estado no aplicativo. A ordem é
persistida em `commercial.registration_order`, protegida por lock transacional,
posição única e permissões exclusivamente de servidor. Exclusão ou atraso no
primeiro login não reutiliza uma posição histórica.

## Controles de ativação

Existem dois controles independentes. Ambos permanecem desligados durante
implantação e testes; ambos devem ser ligados na abertura comercial:

1. `commercial.launch_settings.billing_enabled = false` no banco;
2. `MERCADO_PAGO_ENABLED=false` nos Secrets das Edge Functions.

Assim, um erro de configuração isolado não cria checkout. O webhook permanece
capaz de concluir um pagamento já iniciado mesmo se a criação de novos
checkouts for desativada.

## Endpoints estáveis

Todos os corpos e respostas usam JSON UTF-8 e `cache-control: no-store`.

### `POST /functions/v1/create-checkout`

Requer JWT Supabase de uma conta confirmada.

Solicitação:

```json
{
  "plan": "annual",
  "requestId": "10000000-0000-4000-8000-000000000001"
}
```

`plan` aceita somente `monthly` ou `annual`. `requestId` é um UUID gerado pelo
cliente e funciona como chave idempotente. O preço, moeda, duração, produto,
parcelamento, URL de webhook e referências são definidos no servidor.

Resposta `201`:

```json
{
  "order_id": "10000000-0000-4000-8000-000000000001",
  "preference_id": "provider-preference-id",
  "checkout_url": "https://www.mercadopago.com.br/checkout/...",
  "status": "preference_created"
}
```

O aplicativo deve abrir somente um `checkout_url` HTTPS pertencente ao Mercado
Pago. O serviço TypeScript em `src/lib/payments.ts` já faz essa validação.

### `POST /functions/v1/prepare-web-checkout`

Requer JWT Supabase de uma conta confirmada e prepara o Payment Brick anual.
O servidor cria a ordem comercial e devolve somente a Public Key, o ambiente e
o e-mail de teste quando o ambiente é `test`. O pagamento seguinte é enviado
por `process-payment` para `POST /v1/orders` do Mercado Pago, em modo
`automatic`, usando a referência externa da ordem comercial.

### `POST /functions/v1/checkout-status`

Requer JWT Supabase. RLS garante que a conta veja somente o próprio pedido.

Solicitação:

```json
{
  "requestId": "10000000-0000-4000-8000-000000000001"
}
```

Resposta:

```json
{
  "order": {
    "id": "10000000-0000-4000-8000-000000000001",
    "status": "approved",
    "product_code": "resumoselect_pro_30d",
    "expected_amount_cents": 1990,
    "currency": "BRL",
    "approved_at": "2026-07-30T12:00:00Z",
    "access_until": "2026-08-29T12:00:00Z",
    "updated_at": "2026-07-30T12:00:01Z"
  }
}
```

Estados possíveis: `created`, `preference_created`, `pending`, `approved`,
`rejected`, `cancelled`, `refunded`, `charged_back`, `expired` e `failed`.

### `POST /functions/v1/mercado-pago-webhook?data.id={resourceId}`

Endpoint público com `verify_jwt=false`, pois a autenticação é a assinatura do
Mercado Pago. O processamento:

1. exige `x-signature`, `x-request-id` e `data.id`;
2. valida HMAC-SHA256 conforme o manifesto oficial;
3. confere que o ID do corpo coincide com o ID da URL;
4. para `order`, busca `GET /v1/orders/{id}` e extrai a transação canônica;
   para `payment`, busca `GET /v1/payments/{id}` com token somente do servidor;
   para `subscription_authorized_payment`, resolve a fatura em
   `GET /authorized_payments/{id}` e então busca o pagamento canônico;
5. compara referência externa, ambiente, valor e moeda;
6. reconhece `subscription_preapproval` e
   `subscription_preapproval_plan` sem conceder acesso;
7. registra o evento de pagamento de modo idempotente;
8. aplica licença somente para pagamento canônico `approved`, na mesma
   transação do registro do evento;
9. após uma aprovação anual, pausa as assinaturas mensais recorrentes elegíveis
   da mesma conta e solicita nova entrega do webhook se essa proteção não puder
   ser concluída.

Retornos de navegador e parâmetros do site nunca concedem licença. As páginas
`/pagamento/sucesso`, `/pagamento/pendente` e `/pagamento/falha` devem apenas
orientar o usuário a voltar ao aplicativo e chamar `checkout-status` seguido da
renovação normal da licença assinada.

## Persistência e auditoria

- `commercial.payment_orders`: pedidos do usuário; leitura própria via RLS,
  escrita somente por funções de servidor.
- `commercial.payment_events`: notificações idempotentes e hash SHA-256 do
  payload; não exposta a clientes.
- `commercial.payment_audit_log`: decisões relevantes sem credenciais ou dados
  de cartão; não exposta a clientes.
- `commercial.entitlements`: recebe `active` somente depois de aprovação
  verificada. Estornos e chargebacks recalculam o período pago restante.

As tabelas comerciais possuem RLS forçada, índices nas chaves de usuário e
pedido, privilégios explícitos e funções `SECURITY DEFINER` com `search_path`
fixo. Credenciais administrativas, token e segredo do webhook nunca entram no
Tauri, no frontend ou no repositório.

## Ativação de produção

Antes de ativar:

1. concluir o cadastro de vendedor e criar a aplicação no Mercado Pago;
2. validar identidade, conta bancária e dados fiscais aplicáveis;
3. registrar um domínio HTTPS e publicar as três páginas de retorno;
4. configurar a URL de webhook no painel do Mercado Pago e ativar o tópico
   `order` para o anual, além de `subscription_preapproval` e
   `subscription_authorized_payment` para o mensal; mantenha `payment` somente
   para pagamentos legados ainda em circulação;
5. salvar `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_PUBLIC_KEY` e `MERCADO_PAGO_WEBHOOK_SECRET` somente
   nos Secrets do projeto ResumeSelect;
6. executar os testes de preferência e a simulação oficial de webhook;
7. executar pgTAP em CI ou outro runner externo autorizado, nunca nesta máquina,
   e consultar os advisors de segurança/desempenho;
8. revisar termos, privacidade, política de cancelamento/estorno e obrigações
   fiscais com profissionais habilitados;
9. preservar licenças existentes e encerrar novas concessões promocionais com
   `founder_limit = 0`;
10. definir `billing_enabled=true` e `free_access_enabled=false`;
11. por último, definir `MERCADO_PAGO_ENABLED=true`.

Documentação oficial usada:

- [Criar preferência do Checkout Pro](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro/preferences/create-preference/post)
- [Configurar notificações de pagamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/payment-notifications)
- [Validar assinatura de Webhooks](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks)
- [Webhooks de assinaturas e tipos de evento](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/additional-content/your-integrations/notifications/webhooks)
- [Consultar pagamento por ID](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro/get-payment/get)
