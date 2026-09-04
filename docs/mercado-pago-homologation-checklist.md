# Homologação do Mercado Pago — ambiente externo

Checklist de teste controlado para o projeto Supabase externo
`oembaepwgmpvonoxstdl`. Não ativa cobrança pública.

## Estado da última consulta somente leitura

- Projeto: `oembaepwgmpvonoxstdl` — ativo e saudável.
- Functions de trial, licença, checkout, status, webhook e retorno estão ativas.
- Na consulta de 21/08/2026, `billing_enabled=true`,
  `free_access_enabled=true` e `founder_limit=50`. O checkout mensal agora usa
  assinatura pendente sem depender de um plano previamente cacheado. Isso não
  é prova de homologação e não autoriza divulgação.
- O checkout não deve ser aberto para clientes enquanto os testes não forem
  concluídos.

## Configuração que o proprietário deve fazer no painel

Crie uma aplicação de teste no Mercado Pago e salve somente nos Secrets das
Edge Functions do projeto externo:

- `MERCADO_PAGO_ACCESS_TOKEN` — credencial de teste;
- `MERCADO_PAGO_PUBLIC_KEY` — chave pública de teste usada pelo formulário seguro;
- `MERCADO_PAGO_WEBHOOK_SECRET` — segredo gerado para o webhook;
- `MERCADO_PAGO_ENVIRONMENT=test`;
- `MERCADO_PAGO_TEST_PAYER_EMAIL` — e-mail do pagador de teste usado no
  checkout mensal (na documentação de homologação do Mercado Pago, use
  `test@testuser.com`);
- `MERCADO_PAGO_RETURN_BASE_URL` — domínio HTTPS que recebe os retornos;
- `MERCADO_PAGO_NOTIFICATION_URL` — endpoint HTTPS da Function
  `mercado-pago-webhook`;
- `MERCADO_PAGO_ENABLED=true` somente durante a janela de teste.

Não envie tokens, segredos ou credenciais pelo chat e não os coloque no
frontend, em `.env` versionado ou no instalador.

## Sequência de teste

1. Criar uma conta de teste confirmada no aplicativo.
2. Iniciar checkout mensal e conferir produto, valor e 1 parcela.
3. Iniciar checkout anual e conferir produto, valor e até 12 parcelas.
4. Testar pagamento aprovado, pendente e recusado com credenciais de teste.
5. Simular `payment`, `subscription_preapproval`,
   `subscription_authorized_payment` e `subscription_preapproval_plan`; conferir
   assinatura, `data.id` e resposta.
6. Reenviar a mesma notificação; o pagamento deve ser idempotente e os eventos
   de assinatura não podem conceder acesso sozinhos.
7. Voltar ao aplicativo e confirmar o status da compra.
8. Com uma mensal ativa, aprovar uma compra anual e confirmar que o servidor
   pausa automaticamente a renovação mensal, preserva o período já pago e
   mantém o acesso anual; reenviar o webhook e confirmar a idempotência.
9. Testar pausa manual da renovação mensal, reativação antes do fim do período,
   estorno e chargeback no ambiente permitido pelo provedor.
10. Confirmar que uma aprovação atualiza somente a conta e o dispositivo
   corretos.
11. Desligar `MERCADO_PAGO_ENABLED` ao terminar a janela de teste.

## Critério de aprovação

Só considerar o checkout pronto quando todos os estados acima tiverem evidência
registrada e o webhook não aceitar notificação sem assinatura válida. A abertura
comercial exige uma decisão separada para `billing_enabled` e
`free_access_enabled`; esta checklist não executa essa mudança.

## Evidência de 25/08/2026 — assinatura mensal

- A consulta autenticada da assinatura retornou `active`, R$ 19,90, próxima
  cobrança em 25/09/2026 e acesso garantido até 31/10/2026.
- Uma nova tentativa mensal na mesma conta foi rejeitada antes da chamada ao
  provedor com `409 active_subscription_exists`.
- `subscription-status` v2, `cancel-subscription` v5 e
  `resume-subscription` v2 estão `ACTIVE` com JWT obrigatório;
  `create-checkout` v33 contém o bloqueio de duplicidade.
- A interface diferencia autorização da confirmação, descarta a tentativa
  pendente quando existe assinatura paga e não usa mais consultas permanentes
  a cada dez segundos.
- O cancelamento possui testes de duas confirmações e preservação do período
  pago. A conta de teste tinha duas assinaturas aprovadas durante o looping;
  o cancelamento v4 encerrou ambas as renovações e preservou o acesso até
  31/10/2026.
- Para novas assinaturas, “Cancelar renovação” usa a pausa reversível do
  Mercado Pago; o cancelamento definitivo do provedor é irreversível. Assim,
  o cliente pode reativar o mensal ou escolher o anual durante o período pago.
- Validação local: 135 testes Vitest, 49 testes Deno, lint e build aprovados.

Esta evidência é de sandbox. Não comprova cobrança real em produção.

## Evidência de 26/08/2026 — portal web e diagnóstico de credenciais

- O portal público está disponível em `https://resumoselect.vercel.app` e usa o
  mesmo projeto Supabase do aplicativo.
- O Payment Brick carregou os campos seguros e o Mercado Pago criou o token do
  cartão (`201`). A chamada seguinte ao `process-payment` foi rejeitada pelo
  provedor com `401 Unauthorized use of live credentials` porque o Secret atual
  é de produção, embora o ambiente esteja em `test`.
- O backend agora converte esse caso em `503 mercado_pago_test_credentials_required`,
  encerra o pedido como `failed` e o frontend exibe uma orientação clara, sem
  looping ou concessão de acesso.
- O status da conta passou a retornar também o pagamento anual confirmado, sem
  expor identificadores do provedor. O portal exibe plano, valor, validade de
  365 dias e ausência de renovação automática.
- O login Google aceita o callback do domínio estável; a conclusão com uma conta
  Google real ainda depende de uma sessão interativa.
- Validação local: 150 testes Vitest, 56 testes Deno, `deno check`, lint e build
  aprovados.

### Pendência objetiva

Substituir `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_PUBLIC_KEY` pelo par da
mesma aplicação em **Testes > Credenciais de teste**, mantendo
`MERCADO_PAGO_ENVIRONMENT=test`. Depois repetir uma compra anual aprovada e
registrar a atualização do entitlement, do portal e do aplicativo Windows.

## Evidência de 04/09/2026 — anual pausa a mensal automaticamente

- A assinatura mensal foi reativada no portal e retornou a `active`, com próxima
  cobrança em 02/10/2026 e acesso preservado até 06/10/2026.
- Uma nova compra anual aprovada foi concluída no Payment Brick, em uma parcela,
  usando os dados oficiais de cartão de teste do Mercado Pago e titular `APRO`.
- O portal confirmou o pagamento anual e estendeu o acesso até 05/10/2028.
- Na mesma atualização, a mensal recorrente passou automaticamente para
  `Renovação pausada`, sem próxima cobrança, preservando o período já pago.
- A evidência confirma o fluxo direto do pagamento anual e a proteção contra
  cobrança recorrente duplicada. Continua sendo evidência de sandbox, não de
  cobrança real em produção.

## Evidência de 04/09/2026 — simulador oficial de Webhooks

- O simulador oficial do Mercado Pago retornou `200 - OK` para `Order (Mercado
  Pago)` após o parser passar a reconhecer o pedido completo dentro de `data`
  e o envelope sem `x-signature`.
- O tópico `Pagamentos` retornou `200 - OK` com `payment.updated` e não alterou
  a licença, pois o simulador é ignorado.
- O tópico `Planos e assinaturas` retornou `200 - OK` com
  `subscription_preapproval` e não concedeu acesso.
- O painel externo não oferece seletores separados para
  `subscription_authorized_payment` e `subscription_preapproval_plan`; ambos
  permanecem cobertos pelos testes automatizados do parser, mas não possuem
  evidência externa individual nesta etapa.
