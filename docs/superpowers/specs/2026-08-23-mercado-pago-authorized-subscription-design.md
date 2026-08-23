# Assinatura autorizada Mercado Pago — desenho técnico e visual

## Objetivo

Substituir o plano mensal pendente por uma assinatura recorrente autorizada, criada com cartão tokenizado pelo SDK oficial do Mercado Pago. O acesso só será concedido após existir um pagamento canônico com status `approved`. Paralelamente, redesenhar a experiência comercial para ficar clara, profissional e vendável, com estados independentes por plano.

## Causa raiz confirmada

O fluxo mensal atual cria `/preapproval` com `status: pending` e sem `card_token_id`. Esse modelo apenas cria uma autorização incompleta e direciona o usuário a um link. As tentativas recentes ficaram em `preference_created`, sem `provider_payment_id`, sem `approved_at` e sem eventos em `commercial.payment_events`.

O modelo correto para recorrência com meio de pagamento definido é:

- tokenizar o cartão no cliente com MercadoPago.js;
- criar `/preapproval` com `card_token_id` e `status: authorized`;
- aguardar o primeiro pagamento autorizado, que pode levar aproximadamente uma hora;
- liberar acesso somente quando o pagamento correspondente estiver `approved`.

## Arquitetura escolhida

### Plano mensal

1. O aplicativo solicita uma intenção mensal autenticada ao Supabase.
2. O servidor cria a ordem comercial e devolve somente dados públicos necessários ao formulário, incluindo a Public Key do ambiente correto.
3. O formulário oficial do Mercado Pago tokeniza o cartão dentro da tela comercial. O ResumeSelect não persiste número, validade ou código de segurança.
4. O token efêmero é enviado uma única vez à Edge Function.
5. A Edge Function cria a assinatura com `status: authorized`, `card_token_id`, `external_reference`, `notification_url` e chave de idempotência.
6. A ordem passa para `pending` enquanto o primeiro pagamento não aparece.
7. Webhook e `checkout-status` consultam o pagamento canônico. Somente `approved` aciona `apply_mercado_pago_payment` e concede 30 dias.
8. Renovações futuras repetem a mesma validação pelo webhook.

### Plano anual

O anual permanece como pagamento único pelo Checkout Pro externo, com 365 dias de acesso após pagamento aprovado. Seu fluxo será preservado para reduzir risco.

### Configuração

- Adicionar `MERCADO_PAGO_PUBLIC_KEY` ao ambiente remoto.
- Nunca expor Access Token ou assinatura secreta no aplicativo.
- Ampliar a CSP do Tauri apenas para os domínios estritamente necessários ao SDK oficial e aos campos seguros do Mercado Pago.
- Teste e produção continuam separados por `MERCADO_PAGO_ENVIRONMENT`.

## Interface comercial

### Direção visual

- Superfície clara, bordas suaves e acento verde-petróleo já associado ao ResumeSelect.
- Tipografia compacta e hierarquia forte, sem roxo genérico, brilho neon ou excesso de cartões.
- Plano anual continua destacado como melhor valor; mensal aparece como alternativa flexível.
- Ícones Phosphor já instalados; nenhuma nova biblioteca visual.
- Layout responsivo sem barra de rolagem horizontal.

### Seleção dos planos

- Cada botão terá estado próprio: `idle`, `loading`, `success` ou `error`.
- Clicar em mensal mostra processamento apenas no mensal.
- Clicar em anual mostra processamento apenas no anual.
- Enquanto um fluxo estiver enviando dados, o outro permanece visualmente estável e fica apenas indisponível para impedir compra duplicada.
- O texto do botão mensal muda de “Assinar plano mensal” para “Preparando pagamento…”.
- O texto do anual muda de “Comprar plano anual” para “Abrindo checkout…”.

### Formulário mensal

- Após selecionar mensal, o cartão mensal expande suavemente para uma etapa de pagamento, sem abrir outro modal sobre o modal atual.
- Exibir resumo: `R$ 19,90 por mês`, renovação automática e cancelamento disponível.
- Campos do cartão são renderizados pelo componente oficial do Mercado Pago.
- Ações: “Confirmar assinatura” e “Voltar aos planos”.
- Mostrar selo de ambiente de teste apenas quando `environment=test`.
- Preservar foco, navegação por teclado, labels, mensagens abaixo dos campos e contraste acessível.

## Estados e mensagens

### Preparação

Título: `Preparando seu pagamento`

Texto: `Estamos conectando você ao ambiente seguro do Mercado Pago.`

### Envio

Título: `Autorizando sua assinatura`

Texto: `Não feche esta tela enquanto o Mercado Pago valida o cartão.`

### Assinatura autorizada, primeira cobrança pendente

Título: `Assinatura autorizada`

Texto principal: `Seu cartão foi validado. O Mercado Pago está processando a primeira cobrança.`

Texto auxiliar: `Esse processamento pode levar aproximadamente uma hora. O acesso será liberado automaticamente quando o pagamento for aprovado.`

Mostrar horário da última verificação e botão `Verificar agora`, sem iniciar polling agressivo.

### Pagamento aprovado

Título: `Pagamento aprovado`

Texto: `Seu ResumoSelect Pro está ativo. Você já pode continuar criando e editando seus resumos.`

Fechar a tela comercial somente depois que a atualização do acesso local também terminar com sucesso.

### Pagamento não aprovado

Título: `Pagamento não aprovado`

Texto: `O Mercado Pago não aprovou esta cobrança. Nenhum acesso foi alterado.`

Exibir uma orientação específica quando o provedor informar motivo seguro para o usuário, além das ações `Tentar novamente` e `Escolher outro plano`.

### Erro técnico

Título: `Não foi possível concluir agora`

Texto: `Seus dados e seus resumos estão seguros. Tente novamente em alguns instantes.`

Nunca mostrar Access Token, payload bruto, identificador interno ou mensagem técnica do provedor.

## Modelo de estado no frontend

O estado global booleano `checkoutBusy` será substituído por uma estrutura explícita:

```ts
type CheckoutPlan = 'monthly' | 'annual'
type CheckoutPhase =
  | 'idle'
  | 'preparing'
  | 'collecting_card'
  | 'authorizing'
  | 'payment_pending'
  | 'approved'
  | 'rejected'
  | 'error'

type CheckoutUiState = {
  plan: CheckoutPlan | null
  phase: CheckoutPhase
  message: string | null
}
```

O componente de coleta do cartão será isolado do restante do diálogo para limitar rerenders e desmontar os campos seguros ao sair da etapa mensal.

## Servidor e segurança

- Validar JWT do usuário nas funções de intenção e autorização.
- Validar plano, valor, moeda, ambiente e referência externa exclusivamente no servidor.
- Aceitar apenas tokens de cartão com formato esperado e nunca registrá-los em logs ou banco.
- Usar `X-Idempotency-Key` derivada da ordem para impedir duplicação de assinatura.
- Confirmar que a assinatura retornada pertence ao vendedor, ao pagador esperado e à ordem correta.
- Não conceder acesso por evento `subscription_preapproval`; esse evento apenas atualiza o estado da assinatura.
- Continuar exigindo pagamento `approved`, valor R$ 19,90, moeda BRL, ambiente coerente e referência externa correspondente antes de conceder acesso.

## Compatibilidade e migração

- Ordens antigas em `preference_created` não concedem acesso e não serão convertidas silenciosamente.
- Uma nova tentativa mensal criará uma nova ordem autorizada.
- O identificador da assinatura será preservado para renovação e suporte.
- Se for necessária DDL, será criada migration, validada com dry-run no projeto vinculado `oembaepwgmpvonoxstdl` e aplicada somente após conferência do alvo.

## Testes obrigatórios

### Unidade

- mensal exige `card_token_id` e envia `status: authorized`;
- token nunca aparece em resposta, log ou persistência;
- idempotência reaproveita a mesma assinatura para a mesma ordem;
- carregamento aparece somente no plano selecionado;
- mensagens corretas para preparação, pendente, aprovado, recusado e erro;
- anual continua abrindo URL confiável do Mercado Pago;
- parsing rejeita respostas inconsistentes do servidor.

### Integração

- Edge Function cria assinatura autorizada de teste;
- webhook simulado continua retornando 200;
- pagamento pendente não concede acesso;
- pagamento aprovado concede exatamente 30 dias;
- evento duplicado não duplica acesso;
- retorno tardio é reconciliado por `checkout-status`.

### Aplicativo

- lint, testes React/Vitest e build web;
- checagens e testes Rust/Tauri;
- validação visual em larguras pequenas e grandes, sem overflow horizontal;
- geração do instalador de prévia;
- compra de teste completa com vendedor, comprador e cartão de teste;
- evidência final no banco: ordem `approved`, evento processado e entitlement ativo.

## Critério de conclusão

O trabalho só estará concluído quando uma nova instalação de teste conseguir criar uma assinatura mensal autorizada, receber ou reconciliar um pagamento aprovado e mostrar `Assinatura ativa` no ResumeSelect. Funções implantadas, testes isolados ou uma tela de sucesso do Mercado Pago não serão tratados sozinhos como homologação completa.
