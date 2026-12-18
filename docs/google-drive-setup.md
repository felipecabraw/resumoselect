# Google Drive no ResumoSelect para Windows

## Estado da integração

Implementação: OAuth desktop com PKCE/S256 e state aleatórios, navegador externo,
retorno em `127.0.0.1` numa porta efêmera, seletor oficial OnePick, acesso
`drive.file`, credencial de renovação protegida no Windows e HTTP no Rust.
Tokens não são enviados ao WebView, ao Supabase ou aos logs. A conexão é separada
da sessão de login do ResumoSelect. A prévia web permite abrir arquivos locais;
esta integração direta com o Drive está restrita ao aplicativo Windows.

## Preparação pelo responsável pelo produto

1. Use um projeto Google Cloud do ResumoSelect. Ative Google Drive API e Google Picker API.
2. Configure a tela de consentimento com nome, suporte, domínio e política de privacidade do produto. Solicite somente `https://www.googleapis.com/auth/drive.file` para este cliente.
3. Crie um cliente OAuth do tipo **Desktop app**, separado do cliente web usado pelo Supabase. O retorno deve ser loopback, conforme as regras de clientes desktop do Google.
4. Se a tela estiver em teste, adicione as contas de homologação. A publicação externa e eventual verificação devem ser concluídas no Google antes de distribuir o recurso. Em modo de teste, tokens de atualização podem expirar em sete dias conforme as regras do Google.
5. No processo que compila o Tauri, defina `GOOGLE_DRIVE_CLIENT_ID` e `GOOGLE_DRIVE_CLIENT_SECRET` com os campos do cliente desktop. Esses identificadores de um cliente público não devem ser confundidos com refresh tokens, chaves de serviço ou segredos do Supabase. Nunca coloque credenciais de serviço no frontend.
6. Compile usando o fluxo de release existente. Sem cliente configurado, a interface informa a indisponibilidade da conexão direta e mantém a alternativa de arquivos locais.

Não há alteração necessária no projeto Supabase. Não reutilize o token do provedor retornado pelo login Google como se fosse uma autorização durável do Drive.

## Comportamento

- Abrir: `prompt=consent select_account` e `trigger_onepick=true`, somente `drive.file`, permitem escolher DOCX, Google Docs ou arquivo portátil. Google Docs é exportado como DOCX antes da conversão local.
- Salvar: a seleção autoriza uma pasta; cada upload cria uma cópia nova, sem sobrescrever arquivos existentes. Resumos portáteis são o caminho recomendado para continuar editando sem perder o modelo interno.
- Upload: sessão resumable do Google, limite de 64 MB. Uma falha pede nova tentativa explícita; não existe fila de sincronização em segundo plano. Uma falha de resposta depois de um envio pode deixar uma cópia no Drive: confira antes de repetir para evitar duplicatas.
- Importação: download limitado a 64 MB, análise DOCX com descompressão limitada, sem execução de macros nem busca de imagens externas. A formatação avançada pode ser simplificada.
- Desconectar: revoga o token no Google antes de removê-lo do Windows. Se estiver offline, tente novamente quando a conexão voltar ou revogue pela Conta Google.

## Homologação obrigatória antes de publicar

- [ ] Conectar uma conta comum em uma instalação Windows limpa; conferir o e-mail mostrado e retorno do navegador.
- [ ] Cancelar consentimento e seleção; testar tempo esgotado e botão Cancelar espera.
- [ ] Salvar portátil, DOCX e PDF; conferir conteúdo e pasta no Drive.
- [ ] Abrir portátil em outro computador e conferir tópicos, itens, imagens e matéria.
- [ ] Abrir um Google Docs, um DOCX externo e um arquivo com formatação não suportada; verificar avisos e cópia local.
- [ ] Revogar permissão na Conta Google e testar reconexão, conta diferente e expiração.
- [ ] Simular falha de rede/cota e conferir que nenhum documento local é perdido.
- [ ] Desconectar e confirmar revogação; conferir a política de privacidade publicada.
- [ ] Confirmar que a assinatura e o atualizador continuam válidos antes de distribuir.

Documentação oficial: [OAuth desktop](https://developers.google.com/identity/protocols/oauth2/native-app),
[Picker desktop](https://developers.google.com/workspace/drive/picker/guides/desktop-mobile-picker),
[escopos](https://developers.google.com/workspace/drive/api/guides/api-specific-auth),
[upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads),
[exportação](https://developers.google.com/workspace/drive/api/guides/manage-downloads).
