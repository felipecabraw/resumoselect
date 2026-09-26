# Estado de prontidão para release e venda

Data da revisão local: 26 de setembro de 2026. Esta revisão inspecionou o
checkout e os registros do projeto; não conseguiu reconfirmar os serviços
remotos.

## Leitura executiva

O produto tem uma base funcional ampla: captura e organização de conteúdo,
OCR local, edição, backup e exportação para DOCX/PDF, junto de conta, licença e
fluxos comerciais implementados. A candidata local está em `0.5.3`.

O projeto ainda não está pronto para divulgação paga ampla. A evidência de
pagamento real continua incompleta, a release assinada da candidata não foi
criada e o estado atual do site, do GitHub e do Supabase não foi reconfirmado.
Primeiro feche a validação local e a release em rascunho; mantenha a promoção
pública bloqueada até os portões comerciais, operacionais e legais abaixo.

## Evidência local confirmada

- `main` acompanha `origin/main` no commit base `585e891`.
- A tag local `v0.5.2` existe. Quatro commits posteriores compõem a candidata
  `0.5.3`; os arquivos de versão e o changelog foram alinhados.
- As alterações preexistentes em `README.md`, `PRIVACY.md` e `TERMS.md` foram
  preservadas e atualizadas para a candidata.
- O repositório contém workflows para validar frontend, Rust, Edge Functions e
  pgTAP em CI, e para criar uma release Windows assinada em rascunho.
- Em 26/09/2026, `npm run validate` passou: lint, 207 testes web, build, `cargo
  fmt`, 78 testes Rust e Clippy. `npm audit --audit-level=low` encontrou zero
  vulnerabilidades; `verify:public` aprovou cinco páginas HTML e metadados, e
  `version:check --stable --tag v0.5.3` passou. O Vite emitiu um aviso não
  impeditivo sobre um bundle JavaScript acima de 500 kB.
- Deno não está instalado neste computador; as tarefas Deno e pgTAP ainda
  precisam passar no CI remoto antes da criação do rascunho assinado.
- Os resultados históricos de testes e de homologação continuam registrados
  nos documentos datados, mas não substituem a validação desta candidata.

## Evidência remota reconfirmada e pendente

- A release pública `Latest` é `v0.5.2`, publicada em 21/09/2026. O instalador
  NSIS x64, a assinatura `.sig` e `latest.json` estão presentes; o endpoint
  `latest.json` respondeu `200`.
- As consultas de tags não encontraram `v0.5.3` no repositório-fonte nem no
  repositório público. A candidata não colide com uma tag remota conhecida.
- O acesso de leitura ao GitHub funciona fora do sandbox. A lista de secrets e
  o resultado do workflow atual ainda não foram consultados; o rascunho público
  da candidata ainda não foi criado.
- O registro de produção de 08/09/2026 descreve os controles comerciais como
  ativos, mas o relatório de pagamentos da mesma data registra que notificações
  reais falhavam na validação HMAC (`HTTP 401`) e não havia prova de uma venda
  real que emitisse licença. Esse estado precisa de uma consulta atualizada.
- O checklist web de 10/09/2026 registra uma prévia da Vercel recusada como
  não autorizada. A implantação publicada hoje também precisa ser conferida.
- Não foi feita consulta ao projeto Supabase durante esta revisão; nenhum estado
  de billing, Auth, segredo ou webhook foi alterado.

## Portões para concluir a candidata

1. Confirmar CI verde, inclusive Deno e pgTAP, e deixar o workflow verificar os
   secrets; então criar e revisar o rascunho assinado.
2. Instalar o setup em uma conta Windows limpa e validar o atualizador a partir
   da versão pública efetivamente disponível, incluindo adiamento e recuperação.
3. Confirmar com uma entrega real assinada do Mercado Pago: resposta `200`,
   pedido aprovado e licença aplicada à conta compradora. Não contornar HMAC.
4. Revalidar cadastro e confirmação de e-mail, Google OAuth, recuperação de
   senha, pagamentos pendentes/recusados, cancelamento, estorno e chargeback.
5. Definir a política de MFA e revisar termos, privacidade, reembolso,
   cancelamento, suporte e obrigações fiscais com profissionais habilitados.

## Regra de promoção

O rascunho serve para revisar o artefato e o atualizador. Não publique a release
como `Latest`, não inicie tráfego pago e não altere configurações de cobrança
até que os portões pendentes sejam aprovados e o estado remoto tenha sido
verificado novamente.
