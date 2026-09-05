+# Relatório de validação de pagamentos — 05/09/2026
+
+## Decisão
+
+**Não aprovado para liberar cobrança em produção ainda.**
+
+O fluxo comercial foi validado em sandbox, inclusive aprovação anual parcelada,
+cancelamento automático da renovação mensal e estorno com recomposição correta
+da licença. Contudo, a confirmação HMAC de uma entrega real de Webhook ainda
+retorna HTTP 401; portanto falta a prova de entrega direta com HTTP 200 antes
+de ativar cobranças reais.
+
+## Testes aprovados
+
+- Login, vínculo interno da conta e checkout anual em sandbox.
+- Payment Brick com opções de 1 a 12 parcelas; compra aprovada em 12 parcelas.
+- Pagamentos anual aprovados, pendentes e recusados.
+- Assinatura mensal: criação, pausa, reativação e cancelamento automático após
+  aprovação anual.
+- Estorno sandbox confirmado pelo Mercado Pago.
+- Regras de acesso após o estorno: o último pagamento ficou `refunded` e a
+  conta voltou ao período anual anterior, ativo até 06/10/2027.
+- Reconciliador de conta publicado: ao abrir a área da conta, o sistema consulta
+  o pedido anual canônico e aplica uma reversão que tenha sido perdida por
+  Webhook.
+- Migrações remotas aplicadas e testes focados de assinatura/assinatura anual
+  executados com sucesso.
+
+## Pendência crítica
+
+As tentativas reais `order.refunded` do Mercado Pago alcançaram a função, mas
+receberam HTTP 401 durante a validação HMAC. A chave correta de assinatura foi
+restaurada no Supabase após comparação de digests, mas ainda é necessário
+registrar uma nova tentativa do provedor com HTTP 200 para atestar a recepção
+direta do Webhook.
+
+Enquanto isso, a recuperação pelo status canônico já impede que um estorno
+deixe acesso indevido quando o usuário abre a área da conta.
+
+## Evidências técnicas
+
+- Branch: `codex/payment-fields-lifecycle`.
+- Commits principais: `a44ff87` e `db0c124`.
+- Funções publicadas: `mercado-pago-webhook`, `checkout-status` e
+  `subscription-status`.
+- Verificações executadas: testes focados de assinatura, ESLint, TypeScript,
+  `git diff --check`, migrações remotas e consulta de estado no Supabase.
+
+## Condição para aprovação final
+
+Registrar uma entrega real do Mercado Pago com:
+
+1. HTTP 200 no `mercado-pago-webhook`;
+2. pagamento/ordem atualizados automaticamente para `refunded`;
+3. licença recalculada para o último período aprovado remanescente.
