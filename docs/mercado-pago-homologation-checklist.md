# Homologação do Mercado Pago — ambiente externo

Checklist de teste controlado para o projeto Supabase externo
`oembaepwgmpvonoxstdl`. Não ativa cobrança pública.

## Estado verificado

- Projeto: `oembaepwgmpvonoxstdl` — ativo e saudável.
- Functions de trial, licença, checkout, status, webhook e retorno estão ativas.
- `billing_enabled=false` e `free_access_enabled=true` permanecem preservados.
- O checkout não deve ser aberto para clientes enquanto os testes não forem
  concluídos.

## Configuração que o proprietário deve fazer no painel

Crie uma aplicação de teste no Mercado Pago e salve somente nos Secrets das
Edge Functions do projeto externo:

- `MERCADO_PAGO_ACCESS_TOKEN` — credencial de teste;
- `MERCADO_PAGO_WEBHOOK_SECRET` — segredo gerado para o webhook;
- `MERCADO_PAGO_ENVIRONMENT=test`;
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
5. Simular a entrega do Webhook e conferir assinatura, `data.id` e resposta.
6. Reenviar a mesma notificação; o resultado deve ser idempotente.
7. Voltar ao aplicativo e confirmar o status da compra.
8. Testar estorno e chargeback no ambiente permitido pelo provedor.
9. Confirmar que uma aprovação atualiza somente a conta e o dispositivo
   corretos.
10. Desligar `MERCADO_PAGO_ENABLED` ao terminar a janela de teste.

## Critério de aprovação

Só considerar o checkout pronto quando todos os estados acima tiverem evidência
registrada e o webhook não aceitar notificação sem assinatura válida. A abertura
comercial exige uma decisão separada para `billing_enabled` e
`free_access_enabled`; esta checklist não executa essa mudança.
