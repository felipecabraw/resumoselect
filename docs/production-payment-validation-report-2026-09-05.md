# Relatório de validação de pagamentos — 08/09/2026

## Decisão

**A configuração de cobrança está ativa; a validação externa final ainda está
pendente.**

O fluxo comercial foi validado em sandbox, inclusive aprovação anual parcelada,
cancelamento automático da renovação mensal e estorno com recomposição correta
da licença. Contudo, a confirmação HMAC de uma entrega real de Webhook ainda
retorna HTTP 401; falta a prova de entrega direta com HTTP 200 antes de ativar
cobranças reais.

## Testes aprovados

- Login, vínculo interno da conta e checkout anual em sandbox.
- Payment Brick com opções de 1 a 12 parcelas; compras aprovadas em 12 parcelas.
- Pagamentos anual aprovados, pendentes e recusados.
- Assinatura mensal: criação, pausa, reativação e cancelamento automático após
  aprovação anual.
- Estorno sandbox confirmado pelo Mercado Pago.
- Regras de acesso após o estorno: o pagamento ficou `refunded` e a conta
  voltou ao período anual anterior.
- Reconciliador de conta publicado: ao abrir a área da conta, o sistema consulta
  o pedido anual canônico e aplica uma reversão perdida por Webhook.

## Evidência adicional de 07/09/2026

- Duas novas compras anuais de sandbox foram aprovadas pela tela real de
  checkout; o banco registrou os pedidos como `approved` e o reconciliador
  confirmou os pagamentos canônicos.
- O painel Webhooks do Mercado Pago enviou o teste oficial de `Order` e mostrou
  `Resposta: 200 - OK`. Esse resultado confirma conectividade e parser, mas o
  simulador oficial é reconhecido como simulação pelo endpoint e não substitui
  uma entrega assinada de uma compra.
- A URL de teste e a URL de produção do painel apontam para a Edge Function
  correta. A assinatura exibida nos dois modos foi comparada por digest com o
  segredo do Supabase e coincide.
- As entregas reais observadas às 16:27:39 e 16:35:06 alcançaram a função, mas
  foram rejeitadas em HMAC. A função foi publicada limpa na versão 69, com
  `verify_jwt=false`, sem diagnósticos temporários.
- As credenciais, a URL de notificação e o ambiente foram atualizados para
  produção. A primeira venda real ainda não ocorreu.

## Pendência crítica

As tentativas reais `order` do Mercado Pago alcançaram a função, mas receberam
HTTP 401 durante a validação HMAC. O segredo atual do aplicativo coincide com o
segredo do Supabase e a implementação local segue o manifesto do SDK oficial,
incluindo preservação de maiúsculas no `data.id`. A divergência restante está
na assinatura efetivamente enviada pelo provedor ou no estado de rotação da
configuração do Mercado Pago; não é seguro contorná-la aceitando Webhooks sem
HMAC.

Enquanto isso, a recuperação pelo status canônico impede que um estorno deixe
acesso indevido quando o usuário abre a área da conta.

## Evidências técnicas

- Branch: `codex/payment-fields-lifecycle`.
- Funções publicadas: `mercado-pago-webhook`, `checkout-status` e
  `subscription-status`.
- Versão remota atual do `mercado-pago-webhook`: 76, ACTIVE, `verify_jwt=false`.
- Verificações executadas: 42 testes Deno da função, `deno task check`,
  `git diff --check` e consulta de versão/código no Supabase.

## Condição para aprovação final

Registrar a primeira entrega real do Mercado Pago com:

1. HTTP 200 no `mercado-pago-webhook`;
2. pagamento/ordem atualizados automaticamente para `approved`;
3. licença emitida para a conta compradora.
