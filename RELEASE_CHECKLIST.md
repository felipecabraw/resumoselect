# Checklist de publicação

Use este documento como portão de qualidade. Nenhuma release pública deve ser promovida enquanto houver item obrigatório pendente.

## Estado verificado localmente em 26/09/2026

### Candidata local

- A branch `main` local acompanha `origin/main` no commit base `585e891`.
- A tag local `v0.5.2` já existe; quatro commits posteriores estão incluídos na
  candidata `0.5.3`. Não reutilize nem mova a tag anterior.
- Os cinco arquivos de versão e o changelog foram alinhados para `0.5.3`.
- As edições locais preexistentes em `README.md`, `PRIVACY.md` e `TERMS.md`
  foram preservadas e incluídas nesta candidata.
- O fluxo de release já cria uma release assinada em rascunho e exige o token
  restrito ao repositório de releases e as duas chaves de assinatura Tauri.

### Estado remoto reconfirmado

- A release pública `Latest` é `v0.5.2`, publicada em 21/09/2026. O instalador
  NSIS x64, a assinatura `.sig` e `latest.json` estão presentes; o endpoint
  `latest.json` respondeu `200`.
- As consultas de tags não encontraram `v0.5.3` no repositório-fonte nem no
  repositório público, então a candidata não colide com uma tag existente.
- O acesso de leitura ao GitHub funciona com permissão ampliada, mas o estado
  dos secrets e do workflow atual ainda precisa ser conferido pelo próprio CI.
- O rascunho público `v0.5.3` ainda não foi criado.
- O registro interno de 08/09/2026 informa cobrança configurada para produção,
  mas notificações reais ainda rejeitadas pela validação HMAC (`HTTP 401`) e
  sem comprovação de licença emitida após uma venda real. O estado remoto atual
  não foi consultado nesta revisão.
- O checklist web de 10/09/2026 registra que a última prévia da Vercel foi
  recusada como não autorizada. A implantação atual não foi reconfirmada.

### Portões ainda abertos

- [x] `npm run validate` passou em 26/09/2026: lint, 207 testes web, build,
  `cargo fmt`, 78 testes Rust e Clippy.
- [x] `npm audit --audit-level=low` não encontrou vulnerabilidades; `verify:public`
  validou as páginas e os assets gerados.
- [ ] Rodar `deno task check/test` e pgTAP no CI autorizado; Deno não está
  instalado neste computador e os testes de banco permanecem restritos ao runner.
- [ ] Enviar a candidata revisada com a tag `v0.5.3`, aguardar CI verde e o
  workflow criar o rascunho assinado; o workflow valida os secrets de publicação.
- [ ] Instalar o setup assinado em ambiente limpo e validar a atualização a
  partir da versão pública realmente instalada.
- [ ] Registrar uma notificação real e assinada do Mercado Pago com resposta
  `200`, pedido aprovado e licença emitida; não enfraquecer a validação HMAC.
- [ ] Homologar cadastro, confirmação de e-mail, login social, recuperação de
  conta e os estados de pagamento, cancelamento e estorno.
- [ ] Definir a política de MFA e obter revisão jurídica/fiscal dos termos,
  privacidade, reembolso, cancelamento e obrigações de venda.
- [ ] Não promover a release para `Latest` nem iniciar divulgação paga enquanto
  os portões acima permanecerem pendentes.

As caixas marcadas nas seções seguintes são evidências históricas de versões e
execuções anteriores. Elas não aprovam automaticamente a candidata `0.5.3`.

## Histórico de validações anteriores

As caixas e registros abaixo descrevem execuções anteriores. Para a candidata
`0.5.3`, use somente os portões atuais listados no início deste documento.

## Código e dados

- [x] `npm run validate` concluído sem falhas.
- [x] `npm audit --audit-level=low` sem vulnerabilidades.
- [x] `cargo audit --file src-tauri/Cargo.lock` revisado; vulnerabilidades bloqueiam a release.
- [x] Migração e reabertura dos documentos de uma instalação anterior validadas.
- [ ] Backup manual criado e importado; backup automático confirmado em `Documentos\ResumoSelect Backups`.
- [x] Instalação da atualização testada com documentos existentes e backup de segurança criado antes da troca de versão.
- [x] Preparação da atualização exige confirmação explícita e não mascara falha inesperada de persistência.

## Fluxos do usuário

- [x] Sequência tópico → texto → imagem → texto preservada na tela, após reiniciar, no DOCX e no PDF.
- [x] Delete/Backspace editam o texto; somente o botão vermelho de lixeira remove o bloco.
- [x] Temas claro, escuro e sistema alteram a interface imediatamente e persistem após salvar.
- [x] Preferências continuam roláveis em janela baixa e em zoom de 125%.
- [x] Paleta de texto abre dentro do aplicativo, aplica a cor e não aciona seletor nativo.

## Artefatos

- [x] Versão idêntica em package.json, package-lock, Cargo e Tauri.
- [x] Setup NSIS x64 instalado em uma conta Windows sem privilégios administrativos.
- [x] DOCX aberto no Microsoft Word ou LibreOffice; ordem, justificação, acentos, listas e imagens conferidos.
- [x] PDF aberto no Edge e Adobe Reader; ordem, justificação, acentos, margens e paginação conferidos.
- [ ] Setup, pacote do atualizador, `.sig` e `latest.json` presentes na release em rascunho.
- [ ] Assinatura Tauri validada pelo atualizador. Authenticode/SmartScreen registrado como risco separado.

## Atualização e publicação

- [ ] Repositório oficial existe; publicar a primeira release para que o endpoint `latest.json` deixe de responder 404.
- [x] Secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` configurados no GitHub Actions.
- [ ] Secret `RELEASES_TOKEN` fine-grained, restrito ao repositório público de releases, configurado.
- [ ] Atualização validada em uma instalação da versão anterior: aceitar, adiar, reiniciar e operar sem rede.
- [ ] Atualização beta.10 publicada e validada partindo da beta.7, com assinatura Tauri conferida.
- [ ] Changelog, termos, privacidade, suporte e notas da release aprovados para divulgação.
- [ ] Teste real do criador concluído e aprovação explícita registrada antes de publicar a release.

## Comercial

- [x] Acesso Developer recuperado no projeto Supabase `oembaepwgmpvonoxstdl`.
- [ ] Migrações aplicadas e seis Edge Functions comerciais implantadas.
- [ ] Credenciais de teste do Mercado Pago salvas somente nos Secrets do Supabase.
- [ ] Compra mensal e anual, pagamento pendente/recusado, webhook, estorno e chargeback homologados.
- [ ] SMTP e confirmação de e-mail homologados.
- [ ] `founder_limit=0`, `free_access_enabled=false`, `billing_enabled=true` e `MERCADO_PAGO_ENABLED=true` aplicados somente após a homologação.
- [ ] Termos, privacidade, cancelamento/reembolso e obrigações fiscais revisados por profissional habilitado.

## Resultado automatizado de 22/07/2026

- `npm run validate`: aprovado.
- Testes web: 30 aprovados.
- Testes Rust: 17 aprovados.
- Navegação real: criação, edição, Delete, temas, Preferências, cor, DOCX e PDF aprovados.
- PDF renderizado: uma página, sem cortes, sobreposição ou caracteres ilegíveis.
- O setup e o aplicativo instalado foram homologados. Permanecem pendentes apenas o repositório remoto, os artefatos assinados e o teste do atualizador publicado.

## Homologação real de 23/07/2026

- Os nove testes solicitados ao criador foram aprovados.
- Documentos antigos permaneceram disponíveis após a instalação.
- Criação, captura ordenada, edição, temas, Preferências, exportação, reabertura e backup foram aprovados no aplicativo instalado.
- A candidata foi promovida para a versão estável `0.4.0`.
