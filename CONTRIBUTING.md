# Como contribuir

Contribuições são bem-vindas. Antes de enviar uma mudança:

1. descreva o problema ou melhoria em uma issue;
2. crie uma branch curta a partir de `main`;
3. mantenha documentos reais, bancos locais, chaves e artefatos fora do Git;
4. execute `npm run validate`;
5. explique o comportamento alterado e como ele foi testado.

Para mudanças no Supabase, use somente o projeto externo vinculado. Docker,
WSL, `supabase start`, `--local` e testes pgTAP executados neste computador não
fazem parte do fluxo deste repositório. Consulte `AGENTS.md` e
`supabase/README.md` antes de publicar migrations ou alterar funções.

Mudanças de captura, persistência, exportação e atualização precisam incluir testes de regressão. Alterações visuais devem preservar navegação por teclado, foco visível e contraste.

Ao contribuir, você concorda que o código será distribuído sob a licença MIT do projeto.
