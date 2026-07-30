# Contratos comerciais e de pagamento

Este documento é o contrato interno estável entre o aplicativo ResumoSelect,
as Edge Functions do projeto **Resume Select Pro** e o futuro site comercial.
Ele não autoriza ativação em produção. O projeto Uiag/controle de contratos não
faz parte desta arquitetura.

## Regra de acesso

- A conta confirmada do criador continua com licença `owner`.
- As primeiras 50 contas elegíveis, ordenadas e registradas atomicamente pelo
  servidor, continuam com licença vitalícia `founder`.
- Enquanto `commercial.launch_settings.billing_enabled` for `false`, as demais
  contas continuam recebendo `launch_free`.
- Quando a cobrança for ativada, contas posteriores ao limite recebem um trial
  único de sete dias. Depois disso, precisam adquirir períodos de 30 dias.
- O preço padrão preparado é R$ 19,90 (`1990` centavos), sempre em BRL.
- Checkout Pro hospeda toda a coleta do meio de pagamento. O ResumoSelect nunca
  recebe número de cartão, CVV ou token de cartão.

O limite dos fundadores não depende de estado no aplicativo. A ordem é
persistida em `commercial.registration_order`, protegida por lock transacional,
posição única e permissões exclusivamente de servidor. Exclusão ou atraso no
primeiro login não reutiliza uma posição histórica.

## Controles de ativação

Existem dois controles independentes e ambos devem permanecer desligados:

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
  "requestId": "10000000-0000-4000-8000-000000000001"
}
```

`requestId` é um UUID gerado pelo cliente e funciona como chave idempotente. O
preço, moeda, duração, produto, URL de webhook e referências são definidos no
servidor.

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

### `POST /functions/v1/mercado-pago-webhook?data.id={paymentId}`

Endpoint público com `verify_jwt=false`, pois a autenticação é a assinatura do
Mercado Pago. O processamento:

1. exige `x-signature`, `x-request-id` e `data.id`;
2. valida HMAC-SHA256 conforme o manifesto oficial;
3. confere que o ID do corpo coincide com o ID da URL;
4. busca `GET /v1/payments/{id}` com token somente do servidor;
5. compara referência externa, ambiente, valor e moeda;
6. registra o evento de modo idempotente;
7. aplica licença somente para pagamento canônico `approved`, na mesma
   transação do registro do evento.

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

## Configuração futura, ainda não autorizada

Antes de ativar:

1. concluir o cadastro de vendedor e criar a aplicação no Mercado Pago;
2. validar identidade, conta bancária e dados fiscais aplicáveis;
3. registrar um domínio HTTPS e publicar as três páginas de retorno;
4. configurar URL/evento de pagamentos no painel do Mercado Pago;
5. salvar `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET` somente
   nos Secrets do projeto Resume Select Pro;
6. executar os testes de preferência e a simulação oficial de webhook;
7. executar pgTAP local e os advisors de segurança/desempenho;
8. revisar termos, privacidade, política de cancelamento/estorno e obrigações
   fiscais com profissionais habilitados;
9. fazer uma migração separada e revisada para ligar `billing_enabled`,
   somente após aprovação explícita;
10. por último, definir `MERCADO_PAGO_ENABLED=true`.

Documentação oficial usada:

- [Criar preferência do Checkout Pro](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro/preferences/create-preference/post)
- [Configurar notificações de pagamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/payment-notifications)
- [Validar assinatura de Webhooks](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks)
- [Consultar pagamento por ID](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro/get-payment/get)
