# Biblioteca, continuidade e Drive — Implementation Plan

> **For agentic workers:** executar task-by-task com superpowers:executing-plans. A execução foi solicitada pelo usuário, em etapas, com validação entre elas.

**Goal:** proteger os documentos e permitir organizar, importar e transportar resumos entre computadores.

**Architecture:** manter SQLite local e os contratos Tauri; acrescentar campos opcionais compatíveis com documentos antigos. O formato portátil preserva o modelo do editor. DOCX/Google Docs são importados como cópias com conversão explícita. Drive usa autorização própria de escopo mínimo e credenciais protegidas no Windows.

**Tech Stack:** React/TypeScript, Tauri/Rust, SQLite, Google Drive API.

**Spec:** solicitação do usuário e análise desta conversa.

## Global Constraints

- Somente Supabase externo `oembaepwgmpvonoxstdl`; nenhuma migration remota necessária.
- Não usar Docker/WSL ou Supabase local neste computador.
- Não alterar Auth, SMTP, segredos ou cobrança remotos.
- Preservar documentos e backups antigos; nenhuma exclusão definitiva por padrão.
- Não publicar release nem instalar sobre a versão do usuário durante a implementação.

## Review Focus

- Falha simultânea de gravação e recuperação mantém a janela aberta.
- Importação com IDs repetidos exige resolução explícita e snapshot antes da substituição.
- Exclusão em lote não permite recriação por autosave nem sucesso parcial.
- Pastas sobrevivem a backup, lixeira e transferência; documentos antigos continuam abrindo.
- Importação limita tamanho/descompressão, higieniza HTML e não busca recursos externos.
- Drive trata cancelamento, expiração, revogação e conflito sem apagar a cópia local.

## Etapas

- [x] 1. Proteção: fechamento seguro, leitura isolada, prévia de restauração, testes com relógio fixo e dependências corrigidas. Arquivos: App.tsx, desktop.ts, lib.rs, testes de acesso.
- [x] 2. Biblioteca: pastas, busca sem acentos, ordenação, seleção múltipla, transações e lixeira. Arquivos: types.ts, Sidebar.tsx, módulo de biblioteca, lib.rs, backups.
- [x] 3. Continuidade: botão Abrir, importação DOCX e arquivo portátil por documento, prévia e cópia nova. Arquivos: módulo de importação, diálogo de arquivos, App.tsx.
- [x] 4. Drive: OAuth desktop no navegador externo com PKCE/loopback, Picker, upload/download, credencial no keyring, configuração de cliente documentada. Nenhuma credencial inventada.
- [x] 5. Layout e conclusão: ações claras na biblioteca/exportação, informações de backup e testes integrados. Verificar lint, testes, build, Rust fmt/test/clippy, auditorias disponíveis e diff final.

Cada etapa acrescenta testes de comportamento e compatibilidade antes de ampliar o escopo. Rollback: voltar ao código anterior mantendo os dados/arquivos originais; não remover campos antigos nem converter o banco de forma destrutiva.

Implementação e validação automatizada concluídas. Ativação Google e homologação real pendentes do cliente OAuth, conforme docs/google-drive-setup.md. Evidências e limitações em docs/library-drive-validation.md.
