# ResumoSelect

Aplicativo gratuito e de código aberto (**Licença MIT**) para Windows que captura textos e imagens por atalho global, organiza o material em pastas e tópicos, sincroniza opcionalmente entre computadores e exporta resumos para DOCX e PDF.

Desenvolvido por **`@servidor_ia_br`**.

- **100% gratuito e sem planos:** todos os recursos de captura, OCR local, pastas por matéria, histórico, lixeira, backups, sincronização opcional na nuvem e exportação estão liberados gratuitamente, sem mensalidades, trial ou cobrança.
- **Apoio voluntário via Pix:** se o ResumoSelect ajudou nos seus estudos, você pode contribuir com qualquer valor pela chave Pix `27b63cef-f146-4ce0-aacf-0590e7f4a13d` ou pelo QR Code disponível no aplicativo e na landing page.
- **Desenvolvimento local:** a raiz web exibe a landing page. Para abrir a interface do aplicativo no navegador durante o desenvolvimento, use `http://localhost:1420/?app=1`.

Os documentos ficam armazenados localmente em SQLite no computador do usuário. Caso opte por entrar com uma conta gratuita para sincronizar entre computadores, o Supabase armazena apenas os dados vinculados à sua conta protegidos por Row Level Security (RLS).

## Biblioteca e continuidade entre computadores

- **Biblioteca:** pastas de matérias, busca sem acentos, ordenação e seleção de vários documentos para mover ou enviar à lixeira.
- **Sincronização opcional na nuvem:** fila offline persistente, isolamento local por conta, imagens em bucket privado e preservação automática de conflitos sem perda de dados.
- **Abrir:** importa DOCX e `.resumoselect` como cópias editáveis; a prévia informa limitações de conversão.
- **Salvar resumo portátil:** preserva tópicos, imagens e matéria em um arquivo por documento. Use **Abrir** no outro computador.
- **Salvar no Google Drive:** envia uma nova cópia portátil, DOCX ou PDF para uma pasta escolhida ([guia de configuração](docs/google-drive-setup.md)).
- **Restaurar backup:** apresenta conflitos antes da importação e cria uma cópia SQLite completa em `Documentos\ResumoSelect Backups` antes da operação.

Backups automáticos vêm ativados por padrão e mantêm até dez cópias JSON completas em `Documentos\ResumoSelect Backups`.

Documentação: [privacidade](PRIVACY.md), [termos de uso e licença](TERMS.md), [licença MIT](LICENSE), [suporte](SUPPORT.md), [segurança](SECURITY.md) e [como contribuir](CONTRIBUTING.md).

## Desenvolvimento

O Supabase deste projeto é exclusivamente externo. Não use Docker, WSL, `supabase start` ou comandos `--local`; as regras de migration e validação estão em [supabase/README.md](supabase/README.md).

```powershell
npm install
npm run tauri dev
```

Comandos de validação:

```powershell
npm run validate
```

## OCR local

O reconhecimento de texto em imagens usa Tesseract.js com o modelo em português. O worker, o core portátil e o modelo de idioma são incluídos no instalador e carregados dinamicamente somente no primeiro uso do OCR. Nenhuma imagem é enviada a servidores e funciona sem internet.

## Licença

Distribuído sob a **Licença MIT**. Consulte [LICENSE](LICENSE) para detalhes.
