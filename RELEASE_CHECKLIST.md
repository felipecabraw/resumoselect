# Checklist de publicação

Use este documento como portão de qualidade. Nenhuma release pública deve ser promovida enquanto houver item obrigatório pendente.

## Código e dados

- [ ] `npm run validate` concluído sem falhas.
- [ ] `npm audit --audit-level=low` sem vulnerabilidades.
- [ ] `cargo audit --file src-tauri/Cargo.lock` revisado; vulnerabilidades bloqueiam a release.
- [ ] Migração e reabertura dos documentos de uma instalação anterior validadas.
- [ ] Backup manual criado e importado; backup automático confirmado em `Documentos\ResumoSelect Backups`.
- [ ] Instalação da atualização testada com documentos existentes e backup de segurança criado antes da troca de versão.

## Fluxos do usuário

- [ ] Sequência tópico → texto → imagem → texto preservada na tela, após reiniciar, no DOCX e no PDF.
- [ ] Delete/Backspace editam o texto; somente o botão vermelho de lixeira remove o bloco.
- [ ] Temas claro, escuro e sistema alteram a interface imediatamente e persistem após salvar.
- [ ] Preferências continuam roláveis em janela baixa e em zoom de 125%.
- [ ] Paleta de texto abre dentro do aplicativo, aplica a cor e não aciona seletor nativo.
- [ ] Pix copia-e-cola, QR Code, recebedor e cidade conferidos.
- [ ] Finalização exibe o agradecimento apenas depois de uma exportação concluída.

## Artefatos

- [ ] Versão idêntica em package.json, package-lock, Cargo e Tauri.
- [ ] Setup NSIS x64 instalado e removido em uma conta Windows sem privilégios administrativos.
- [ ] DOCX aberto no Microsoft Word ou LibreOffice; ordem, justificação, acentos, listas e imagens conferidos.
- [ ] PDF aberto no Edge e Adobe Reader; ordem, justificação, acentos, margens e paginação conferidos.
- [ ] Setup, pacote do atualizador, `.sig` e `latest.json` presentes na release em rascunho.
- [ ] Assinatura Tauri validada pelo atualizador. Authenticode/SmartScreen registrado como risco separado.

## Atualização e publicação

- [ ] Repositório oficial e endpoint configurado existem e estão acessíveis publicamente.
- [ ] Secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` configurados no GitHub Actions.
- [ ] Atualização validada em uma instalação da versão anterior: aceitar, adiar, reiniciar e operar sem rede.
- [ ] Changelog, termos, privacidade, suporte e notas da release revisados.
- [ ] Teste real do criador concluído e aprovação explícita registrada antes de publicar a release.

## Resultado automatizado de 22/07/2026

- `npm run validate`: aprovado.
- Testes web: 30 aprovados.
- Testes Rust: 17 aprovados.
- Navegação real: criação, edição, Delete, temas, Preferências, cor, Pix, DOCX e PDF aprovados.
- PDF renderizado: uma página, sem cortes, sobreposição ou caracteres ilegíveis.
- Pendente para a versão candidata: setup novo, teste em aplicativo desktop instalado, repositório remoto e atualização assinada.
