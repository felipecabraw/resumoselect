# Validação da biblioteca e continuidade — 9 de dezembro de 2026

Branch de desenvolvimento: `feat/library-drive-continuity`. Alterações locais ainda não publicadas nem instaladas sobre a versão em uso.

## Entrega implementada

- Fechamento protegido, isolamento de documentos inválidos, revisão dos conflitos de backup e snapshot SQLite antes da restauração.
- Pastas por matéria, busca sem acentos, ordenação, movimentação e lixeira em lote; restauração em lote na lixeira nativa.
- Botão Abrir para DOCX e `.resumoselect`; prévia e cópia com identificador novo. O formato portátil preserva o modelo interno; DOCX pode simplificar estilos avançados.
- Drive opcional: autorização separada do login, PKCE/loopback/OnePick, escopo `drive.file`, credencial protegida no Windows, exportação PDF/DOCX/portátil e importação de Google Docs via DOCX.
- Diálogos nativos, informações de destino e segurança dos backups, documentação de privacidade e configuração.
- Capturas recebidas durante transações são reaplicadas no estado final. Se o alvo foi excluído, cria-se uma cópia de recuperação; um tópico ausente não descarta a captura.

## Verificações automatizadas

- Interface: 48 arquivos, **227 testes aprovados**.
- Rust: **88 testes aprovados**, um benchmark ignorado na suíte comum e executado separadamente com sucesso.
- ESLint, TypeScript/build de produção, Rust fmt, Clippy com warnings negados, verificação de versões e páginas públicas aprovados.
- Fluxo Playwright em Edge headless com conta e arquivos sintéticos: criar pasta, selecionar/mover dois documentos, importar portátil, importar DOCX com JPEG e confirmar conversão para PNG persistida, abrir/fechar diálogos e verificar indisponibilidade explícita do Drive sem cliente. Nenhum erro de página. Captura local: `output/library-smoke.png`.
- Revisão independente dos pontos de concorrência e imagens concluída sem achado restante de alto impacto nesses pontos.

## Dependências e limitações

`npm audit`: zero vulnerabilidades conhecidas. `cargo audit`: zero entradas na categoria vulnerabilidades; continuam avisos de manutenção para chrono, paste, proc-macro-error, zbus_names, zvariant e zvariant_derive, e avisos de soundness para event-listener e glib. Os avisos não foram suprimidos. A árvore atual do alvo Windows não inclui chrono/event-listener/glib; outras plataformas precisam de validação própria. Pacotes retirados do registro foram atualizados para versões disponíveis.

O build ainda avisa sobre o tamanho do chunk de exportadores, carregado separadamente. Medir uso real antes de reorganizá-lo. Ferramentas/testes Deno não foram executados; as funções remotas não foram modificadas.

Não há cliente OAuth Google configurado neste ambiente. Upload, download, seleção e revogação **não foram homologados com uma conta real**. Seguir `google-drive-setup.md` antes de distribuir. Não existe sincronização automática nem edição colaborativa bidirecional. Cada envio cria uma cópia; cada importação preserva os documentos existentes.

Nenhum banco de produção, Auth, SMTP, cobrança ou segredo remoto foi alterado. A mudança de esquema é local e aditiva (SQLite 3), com testes de migração 2→3, repetição e rejeição de versão futura. Backups antigos versão 1 continuam aceitos; novos backups versão 2 incluem pastas, mas não toda a lixeira/histórico nem criptografia adicional. Para voltar a uma versão antiga, preserve o banco e use cópias de segurança compatíveis; não tente reduzir o esquema em uso manualmente.

## Medição inicial de armazenamento

Benchmark sintético Rust em SQLite em memória, build debug, neste computador. Tempo agregado para salvar o conjunto, carregar e serializar backup; não representa inicialização completa, renderização, OCR ou arquivos reais com imagens. Serve como referência reproduzível, sem promessa de desempenho em produção.

| Documentos | Texto por documento | Salvar conjunto | Carregar | Serializar backup | Bytes do backup |
|---|---:|---:|---:|---:|---:|
| 100 | 8.192 bytes | 38 ms | 5 ms | 31 ms | 837.776 |
| 1.000 | 8.192 bytes | 342 ms | 84 ms | 371 ms | 8.377.976 |
| 100 | 131.072 bytes | 519 ms | 130 ms | 648 ms | 13.125.776 |

Reproduzir: `cargo test --locked --manifest-path src-tauri/Cargo.toml library::tests::measure_library_scaling -- --ignored --nocapture`.

## Antes de instalar/distribuir

Executar o roteiro manual em `TESTING.md` numa conta Windows descartável, com cópia de segurança e uma instalação assinada de teste. Conferir atualização, captura global, fechamento com falhas reais de disco, restore e reinício. Completar a homologação OAuth, conta diferente, rede indisponível e outro computador descrita em `google-drive-setup.md`.
