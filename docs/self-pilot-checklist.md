# Roteiro de teste pessoal do ResumoSelect

Use este roteiro para validar a versão antes do lançamento. Ele substitui o
piloto com terceiros nesta fase: o criador executa o fluxo completo e registra
qualquer atrito com uma captura de tela, o horário e a ação que estava fazendo.

## Preparação

1. Abra o aplicativo Windows instalado a partir do build que será avaliado.
2. Confirme que o Supabase local está desativado e que o aplicativo aponta para
   o projeto externo `oembaepwgmpvonoxstdl`.
3. Use um e-mail de teste que você consiga acessar. Não use o e-mail do criador
   se quiser validar o caminho de uma conta nova.
4. Não use Docker, WSL, `supabase start`, comandos `--local` ou `supabase test
   db`.

## Fluxo principal

Marque cada item somente depois de concluir a ação:

- [ ] Abrir o aplicativo sem documentos e entender o primeiro passo.
- [ ] Clicar em **Minha conta** → **Criar conta**.
- [ ] Informar nome completo, e-mail e senha com pelo menos 8 caracteres.
- [ ] Receber o código de 6 dígitos e confirmar o e-mail dentro do aplicativo.
- [ ] Verificar que o acesso aparece como **Período gratuito ativo**.
- [ ] Criar o primeiro documento.
- [ ] Criar um tópico com `Alt + Q`.
- [ ] Capturar um trecho de texto com `Alt + A`.
- [ ] Capturar uma área da tela com `Alt + S`.
- [ ] Editar o texto, mover um bloco e testar **Mesclar acima**.
- [ ] Ouvir as confirmações sonoras e conferir se cada ação acontece uma vez.
- [ ] Exportar o documento para DOCX e para PDF.
- [ ] Fechar e reabrir o aplicativo; confirmar que o resumo continua no computador.
- [ ] Criar um backup e confirmar a pasta `Documentos\ResumoSelect Backups`.
- [ ] Sair da conta, entrar novamente e atualizar o status.

## Cenários de erro

- [ ] Digitar senha incorreta e conferir se a mensagem orienta a tentar novamente.
- [ ] Tentar criar uma conta com e-mail já existente e conferir se a mensagem
      orienta usar **Entrar**.
- [ ] Informar código incompleto, código errado e código expirado.
- [ ] Reenviar o código uma vez e usar somente o e-mail mais recente.
- [ ] Desconectar a internet depois de um acesso válido e confirmar que a
      licença offline mantém o comportamento previsto.
- [ ] Restaurar um backup de teste e confirmar que nenhum documento atual é
      substituído sem confirmação.

## Critérios para aprovação pessoal

O fluxo está pronto para um lançamento controlado quando você consegue:

1. sair da instalação vazia até o primeiro texto capturado sem consultar o
   código-fonte;
2. entender cada mensagem de erro e saber qual ação tomar;
3. fechar e reabrir sem perder o material;
4. exportar um resumo útil em menos de dez minutos;
5. repetir o caminho em uma conta nova sem intervenção manual no Supabase.

Registre os três maiores atritos, mesmo que sejam pequenos. Eles definem a
próxima correção; não tente melhorar tudo ao mesmo tempo.

## O que não deve ser simulado localmente

O fim dos sete dias, aprovação de pagamento e chargeback devem ser validados no
ambiente externo de homologação. Não altere datas no banco de produção para
simular esses estados.
