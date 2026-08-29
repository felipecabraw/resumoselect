# ResumeSelect production readiness design

## Goal

Preparar o branch local do ResumeSelect para uma abertura comercial controlada,
corrigindo bloqueios técnicos e lacunas de produto que possam ser resolvidos
sem publicar código, ativar cobrança ou trocar credenciais externas.

## Current boundary

O código-fonte permanece no repositório privado `felipecabraw/resumoselect`.
O projeto Supabase autorizado é exclusivamente
`oembaepwgmpvonoxstdl`. O site público é
`https://resumoselect.vercel.app` e os binários são distribuídos por
`felipecabraw/resumoselect-releases`.

A branch local contém a correção de áudio persistente e de troca automática de
saída, mas está à frente da branch remota. A cobrança remota ainda está em
homologação e o repositório de releases ainda aponta para uma beta anterior.

## Non-negotiable requirements

- Não alterar os sons existentes nem desativar os atalhos ativos por padrão.
- Não enviar push, criar release pública, publicar site ou ativar cobrança.
- Não alterar secrets, SMTP, Auth, Mercado Pago ou configurações remotas sem
  intervenção autorizada do proprietário.
- Não usar Docker, WSL, `supabase start`, comandos Supabase `--local` ou
  `supabase test db` nesta máquina.
- Nunca registrar ou expor tokens, chaves privadas, dados de cartão ou conteúdo
  dos documentos.
- Documentos, imagens, OCR e backups continuam locais no Windows.

## Workstreams

1. Corrigir a incompatibilidade do Clippy do runner do GitHub sem mudar o
   comportamento da conversão de pixels.
2. Adicionar recuperação de senha e revisar o ciclo de autenticação, mantendo
   o callback PKCE e a confirmação por código.
3. Registrar um diagnóstico factual de prontidão e alinhar os documentos de
   operação, sem transformar homologação em promessa de venda.
4. Auditar áudio, acesso comercial, backend Supabase, atualizador, release,
   landing e portal com agentes separados; só aplicar correções reproduzíveis
   acompanhadas de testes.
5. Executar a validação final e gerar um setup local de teste. A matriz física
   de áudio, o login real, o pagamento real, a publicação e a ativação dos
   secrets continuam como portões humanos.

## Acceptance criteria

- O branch local passa a validação aplicável ao Rust estável usado pelo CI.
- O fluxo de senha esquecida possui testes de solicitação, callback e troca de
  senha, sem armazenar senha ou token no código.
- Cada correção de código tem teste regressivo e revisão independente.
- O diagnóstico separa evidência automatizada, configuração remota e teste
  físico/manual.
- O setup local é gerado depois de todas as correções e seu hash é registrado.
- O relatório final contém somente as ações externas que ainda exigem a pessoa
  proprietária no dia seguinte.
