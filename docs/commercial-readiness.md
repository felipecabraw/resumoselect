# Prontidão comercial do ResumoSelect

Atualizado em 14 de agosto de 2026. Este documento organiza a evolução para
divulgação e vendas sem ativar cobrança, sem publicar segredos e sem substituir
a homologação do checkout por uma promessa de marketing.

## Leitura executiva

O ResumoSelect já tem uma proposta diferenciada: captura texto e imagem sem
troca de janela, OCR local, tópicos e blocos, mesclagem, busca, histórico,
backups de recuperação, edição e exportação para Word/PDF. A landing page já
mostra telas reais, explica o feedback sonoro como confirmação de interface,
apresenta o método de estudo com linguagem responsável e oferece 7 dias sem
cartão.

O próximo salto não é adicionar mais recursos à página. É provar, com usuários
reais, que o caminho até o primeiro resumo é simples, que a instalação é
confiável e que o pagamento/retorno de acesso funciona antes de comprar tráfego.

## Estado atual e regra de comunicação

- O Supabase utilizado é exclusivamente o projeto externo
  `oembaepwgmpvonoxstdl`.
- A cobrança permanece desligada até a homologação controlada do Mercado Pago.
- O plano mensal é recorrente no cartão, por R$ 19,90/mês. O plano anual é um
  pagamento único de R$ 159,90 por 12 meses, sem renovação automática.
- O site deve dizer “teste grátis” enquanto não houver URL HTTPS de compra
  configurada; só deve dizer “assinar” quando o plano correspondente estiver
  realmente apontando para um checkout publicado.
- CPF não faz parte do cadastro do aplicativo. Se for necessário, fica restrito
  ao fluxo do provedor de pagamento.
- Não executar Docker, WSL, `supabase start`, comandos `--local` ou `supabase
  test db` nesta máquina. pgTAP deve rodar em CI/runner externo autorizado.

## Portões antes de divulgar amplamente

### P0 — confiança e operação

1. Homologar o cadastro no aplicativo: nome completo, e-mail, senha, código de
   confirmação, início automático do trial e primeiro uso sem cartão.
2. Testar o ciclo completo: primeiro capture, edição, mesclagem, exportação,
   backup, fechamento e reabertura do aplicativo.
3. Homologar o Mercado Pago em ambiente de teste: assinatura mensal
   recorrente no cartão, compra anual única, aprovado, pendente, recusado,
   webhook repetido, retorno, restauração de acesso, cancelamento da mensal,
   estorno e chargeback.
4. Confirmar que o webhook valida a origem, é idempotente e atualiza o acesso
   somente após aprovação verificada. O Mercado Pago recomenda Webhooks para
   receber mudanças de estado do pagamento e permite simular notificações antes
   da abertura comercial.
5. Produzir instalador Windows assinado e testar em um computador limpo. A
   assinatura ajuda a identificar o editor, mas a reputação do arquivo ainda
   precisa ser construída; não prometer “sem aviso do Windows” no lançamento.
6. Revisar termos, privacidade, cancelamento/estorno, suporte, recibo e
   obrigações fiscais com os responsáveis habilitados.

### P1 — conversão e prova

1. Rodar um piloto fechado com 5 a 10 estudantes de Direito/concurso. Medir o
   tempo até o primeiro resumo, primeiro export e retorno no dia seguinte.
2. Coletar 2 ou 3 depoimentos autorizados e um vídeo curto mostrando captura,
   organização, mesclagem e exportação com um resumo real.
3. Manter a comunicação aberta para estudantes em geral que querem otimizar os
   estudos no Windows e ainda montam resumos manualmente em várias janelas.
4. Usar uma chamada principal: “Crie seu próprio material de revisão em 7 dias,
   sem cartão”. O plano anual deve ser a opção recomendada, com a economia em
   reais visível e sem esconder as condições.
5. Instrumentar somente eventos de funil, nunca o conteúdo dos documentos:
   visita, clique no download, instalação, cadastro, e-mail confirmado, trial
   iniciado, primeira captura, primeiro export, retorno no dia 2/7, checkout,
   pagamento aprovado e restauração. Para campanhas, manter `utm_source`,
   `utm_medium`, `utm_campaign` e `utm_id`; o Google recomenda esses parâmetros
   para identificar a origem do tráfego.

### P2 — escala depois do sinal

- Publicar conteúdo demonstrando o método: antes/depois de um trecho, criação de
  tópicos, revisão do próprio resumo e exportação.
- Testar uma segunda versão da landing apenas depois de existir uma linha de base
  de conversão.
- Avaliar indicação/afiliados e mídia paga somente depois de conhecer ativação,
  retenção no trial, aprovação de pagamento e custo por aquisição.

## Painel mínimo de decisão

| Etapa | Métrica | Pergunta de decisão |
| --- | --- | --- |
| Ativação | cadastro → e-mail confirmado | O onboarding está claro? |
| Primeiro valor | confirmado → primeira captura | O usuário entende a captura? |
| Resultado | primeira captura → primeiro export | O resumo fica útil e compartilhável? |
| Retenção | retorno no dia 2 e no dia 7 | O material vira parte da rotina? |
| Receita | checkout → aprovado | O preço, checkout e confiança estão funcionando? |
| Qualidade | erros de instalação, OTP e pagamento | O suporte consegue resolver sem improviso? |

## Próxima sequência recomendada

1. Fechar o roteiro de homologação com um usuário interno.
2. Executar piloto fechado e registrar evidências de ativação.
3. Corrigir os três maiores atritos encontrados.
4. Publicar instalador assinado e a landing com links reais somente quando o
   checkout estiver aprovado.
5. Começar divulgação orgânica com demonstrações e depoimentos autorizados.
6. Revisar métricas após 14 dias antes de investir em anúncios.

## Fora do escopo desta etapa

Não ativar `billing_enabled`, não trocar segredos, não configurar SMTP/Mercado
Pago em produção, não publicar release e não enviar campanha paga sem aprovação
explícita e sem os portões P0 concluídos.
