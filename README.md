# ResumoSelect

Aplicativo para Windows que captura textos e imagens, organiza o material em tópicos e exporta resumos para DOCX e PDF.

A raiz web exibe a landing page comercial. Para abrir a interface do aplicativo
no navegador durante o desenvolvimento, use `http://localhost:1420/?app=1`.
Os CTAs usam a release pública enquanto os links de compra não estiverem
configurados. Defina `VITE_LANDING_MONTHLY_PURCHASE_URL` e
`VITE_LANDING_ANNUAL_PURCHASE_URL` com as páginas HTTPS de cada plano.
`VITE_LANDING_PURCHASE_URL` permanece como fallback geral e
`VITE_LANDING_DOWNLOAD_URL` pode sobrescrever o link do instalador. Essas
variáveis são públicas e nunca devem conter segredos.
Quando configuradas, as mesmas URLs são abertas pelos botões de assinatura
do aplicativo após o fim do teste. Se estiverem ausentes, o aplicativo usa o
checkout seguro do Supabase/Mercado Pago como fallback.

O ResumoSelect Pro exige conta. Novas contas elegíveis recebem um único período
gratuito de sete dias e depois podem comprar 30 dias por R$ 19,90 ou 12 meses
por R$ 159,90. O plano anual permite até 12 parcelas no cartão, conforme as
opções do meio de pagamento. O plano mensal tem cobrança recorrente até o
cancelamento da renovação; o plano anual é uma compra única, sem renovação
automática. A conta do criador mantém uma licença `owner` vitalícia e licenças
vitalícias concedidas na fase inicial continuam válidas.

Os documentos permanecem armazenados localmente no computador do usuário. O Supabase recebe somente os dados necessários de conta, acesso, dispositivos e licenças.

Backups automáticos vêm ativados por padrão e mantêm até dez cópias JSON completas em `Documentos\ResumoSelect Backups`. Essa pasta fica fora dos dados internos do aplicativo para sobreviver a atualizações e desinstalações. Como as cópias podem conter textos e imagens confidenciais, elas dependem da proteção da conta do Windows e não possuem criptografia adicional.

Documentação para usuários e contribuidores: [privacidade](PRIVACY.md), [termos de uso](TERMS.md), [suporte](SUPPORT.md), [segurança](SECURITY.md) e [como contribuir](CONTRIBUTING.md).

## Desenvolvimento

O Supabase deste projeto é exclusivamente externo. Não use Docker, WSL,
`supabase start` ou comandos `--local`; as regras de migration e validação estão
em [supabase/README.md](supabase/README.md).

```powershell
npm install
npm run tauri dev
```

Comandos de validação:

```powershell
npm run lint
npm test
npm run build
npm run version:check
npm audit --audit-level=low
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets --all-features -- -D warnings
cargo audit --file src-tauri/Cargo.lock
```

O audit bloqueia vulnerabilidades conhecidas. Avisos de manutenção sem correção disponível em dependências transitivas do Tauri são revisados separadamente e não devem mascarar vulnerabilidades reais.

## OCR local

O reconhecimento de texto em imagens usa Tesseract.js com o modelo em português. O worker, o core portátil e o modelo de idioma são incluídos no instalador e carregados dinamicamente somente no primeiro uso do OCR. Nenhuma imagem é enviada a servidores e o primeiro reconhecimento também funciona sem internet; ele pode demorar mais enquanto o mecanismo local é inicializado. O mesmo worker é reutilizado nas próximas capturas.

## Release e atualizações

O código permanece no repositório privado `felipecabraw/resumoselect`. Os
instaladores assinados e o `latest.json` são publicados separadamente no
repositório público `felipecabraw/resumoselect-releases`, que não recebe o
código-fonte nem credenciais.

O endpoint do updater já está configurado em `src-tauri/tauri.conf.json` como:

```text
https://github.com/felipecabraw/resumoselect-releases/releases/latest/download/latest.json
```

Configure apenas estes secrets em **Settings → Secrets and variables → Actions**:

- `TAURI_SIGNING_PRIVATE_KEY`: conteúdo integral da chave privada gerada pelo Tauri;
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: senha da chave.
- `RELEASES_TOKEN`: token fine-grained restrito somente ao repositório
  `felipecabraw/resumoselect-releases`, com permissão `Contents: Read and write`.

O `GITHUB_TOKEN` automático não pode publicar em outro repositório. Não reutilize
um token amplo com acesso aos demais projetos e nunca envie a chave privada,
senha, tokens, certificados ou arquivos `.env` ao repositório.

### Gerar um setup local assinado

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY=(Get-Content -Raw 'C:\Users\Usuario\.tauri\resumoselect.key')
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD='sua-senha'
npm run tauri:build:release
```

### Publicar uma nova versão

1. Atualize a versão de forma idêntica em `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` e `src-tauri/tauri.conf.json`.
2. Mova as notas de **Não publicado** no `CHANGELOG.md` para a nova versão.
3. Execute `npm run version:check` e toda a validação local.
4. Use a tag correspondente à versão aprovada (por exemplo, `v0.5.3`). O
   workflow exige que a tag corresponda à versão do projeto e cria somente um
   rascunho. Para que `/releases/latest` encontre a versão após os testes,
   publique-a sem marcar como prerelease.
5. Crie e envie a tag correspondente à versão aprovada, por exemplo:
   `git tag v0.5.3` e `git push origin v0.5.3`.
6. O workflow cria uma release em **rascunho** com o setup NSIS, a assinatura `.sig` e o `latest.json`.
7. Baixe e teste o setup do rascunho em uma instalação limpa. Depois, publique manualmente a release sem marcá-la como prerelease.

Após a publicação, instalações existentes consultam o `latest.json`, comparam a versão, exibem o aviso e aguardam a confirmação do usuário para baixar o NSIS. O aplicativo valida a assinatura Tauri, instala em modo passivo e só reinicia quando o usuário solicitar. Antes da instalação, salva as alterações pendentes e cria um snapshot de recuperação; se o processo falhar, ele permanece aberto para uma nova tentativa manual.

Builds oficiais usam `src-tauri/tauri.release.conf.json`, que desabilita
explicitamente DevTools. O recurso Cargo `devtools` também não é compilado no
release. Atalhos e menu de contexto são bloqueados no frontend de produção, mas
isso é apenas endurecimento contra inspeção casual: código entregue ao
computador do usuário nunca pode ser considerado inacessível a engenharia
reversa. O desenvolvimento com `npm run tauri dev` permanece depurável.

> A assinatura Tauri protege as atualizações, mas não substitui Authenticode. Um certificado de assinatura de código Windows é recomendado para reduzir alertas do SmartScreen no primeiro download.

Consulte também o [CHANGELOG.md](CHANGELOG.md), o [roteiro de testes](TESTING.md) e o [checklist de publicação](RELEASE_CHECKLIST.md).
Para a abertura paga, siga o [roteiro de ativação da beta comercial](docs/production-activation.md).

## Licença

Todos os direitos reservados. Consulte [LICENSE](LICENSE). Desenvolvido por **@projetoddp**.
