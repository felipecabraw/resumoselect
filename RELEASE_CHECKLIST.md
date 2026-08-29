# Checklist de publicação

Use este documento como portão de qualidade. Nenhuma release pública deve ser promovida enquanto houver item obrigatório pendente.

## Estado verificado em 29/08/2026

- O código local contém as correções atuais e ainda não houve push ou merge;
  confirme o commit e a contagem de avanço antes de enviar a branch.
- O PR #1 continua como rascunho e `UNSTABLE`; o CI remoto disponível é de um
  commit anterior e falhou no Clippy do Rust estável mais novo.
- O site Vercel está online, mas a landing ainda informa checkout em
  homologação.
- O repositório público de releases existe e sua versão `Latest` é a
  `v0.5.0-beta.7`; a beta.10 local ainda não foi publicada.
- O projeto Supabase remoto está alinhado e com as Functions comerciais ativas;
  isso não equivale à homologação de pagamento real.
- O portal web conclui confirmação de e-mail por código, mantém pagamento anual
  pendente visível e não exibe mensagens desconhecidas do provedor.
- O atualizador aguarda confirmação manual no início e falha fechado diante de
  erro inesperado na persistência dos documentos.
- A atualização de acesso usa leitura da entitlement quando já existe acesso;
  o `orderId` do checkout é persistido antes de abrir o portal.
- O preview local beta.10 foi recriado em português-BR; é um setup de teste sem
  assinatura Authenticode e sem publicação no canal do atualizador.
- Os portões de credenciais de produção, teste autenticado do Mercado Pago,
  aprovação legal/fiscal, publicação do instalador assinado e matriz física de
  áudio continuam pendentes.

Os itens abaixo mantêm o histórico da checklist e não devem ser marcados como
concluídos apenas por esta consulta.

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
