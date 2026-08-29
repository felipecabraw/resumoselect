# Estado atual de prontidão para produção

Data da verificação: 29 de agosto de 2026

## Resultado executivo

O código local avançou tecnicamente, mas o ResumeSelect ainda não deve ser
aberto para venda pública ou publicidade paga. A branch local contém as
correções de áudio persistente/troca de saída, a compatibilidade com o Clippy
atual e a recuperação de senha. O branch ainda não foi enviado ao GitHub e o
checkout real do Mercado Pago ainda não possui homologação completa.

## Repositório e CI

- Repositório de código: `felipecabraw/resumoselect`, privado.
- Branch local: `codex/commercial-licensing`.
- A branch local contém as correções desta verificação e ainda não foi enviada
  para `origin/codex/commercial-licensing`; confirme o commit e a contagem de
  avanço imediatamente antes do push.
- O PR #1 continua aberto como rascunho, com estado remoto `UNSTABLE`.
- O CI remoto disponível é referente ao commit antigo `fbb7864`.
- Nesse CI, Edge Functions, pgTAP, preview do Windows e Vercel passaram; o
  job de aplicação falhou no Clippy do Rust estável mais novo por
  `chunks_exact_to_as_chunks`. O código local contém a correção e passou no
  Clippy local, mas isso só será confirmado no GitHub depois do push.
- Não há push, merge ou publicação executados nesta verificação.

## Site e distribuição

- `https://resumoselect.vercel.app` responde HTTP 200 e o deploy Vercel está
  pronto.
- A landing page e as telas de login/cadastro do portal renderizam no
  navegador real.
- A landing ainda informa que o checkout está em homologação.
- O botão público de download aponta para a release mais recente do repositório
  de distribuições, que atualmente é `v0.5.0-beta.7`.
- `felipecabraw/resumoselect-releases` é público e possui `.exe`, `.sig` e
  `latest.json` da beta.7. A beta.10 ainda não foi publicada.
- O endpoint atual do updater responde, mas aponta para a beta.7; a atualização
  para a versão que contém a correção de áudio ainda precisa ser publicada e
  testada.

## Setup local para testes

- Arquivo gerado localmente:
  `src-tauri/target/release/bundle/nsis/ResumoSelect_0.5.0-beta.10_x64-setup.exe`.
- Tamanho: `11.786.170` bytes. SHA-256:
  `4EAF17C37A0124BE198C5421E47D3BF6F5D5DEC3147514BB1BBF700EE3B23980`.
- O instalador foi criado pela configuração de preview em português-BR,
  sem artefatos do atualizador; `Authenticode: NotSigned` é esperado neste
  setup de teste. A assinatura oficial permanece uma etapa do workflow remoto.

## Supabase e autenticação

- Projeto verificado: `oembaepwgmpvonoxstdl`.
- As 18 migrations locais estão alinhadas com as migrations remotas.
- As tabelas comerciais verificadas estão com RLS habilitado.
- As Functions de trial, dispositivo, licença, checkout, retorno, webhook,
  status, cancelamento, reativação e portal estão ativas no projeto remoto.
- O aplicativo e o portal usam a mesma autenticação Supabase com PKCE.
- O código local oferece cadastro com confirmação por código, Google OAuth,
  trial, licença de dispositivo e recuperação de senha. O portal web agora
  também conclui a confirmação por código e permite consultar um pagamento
  anual pendente.
- O SMTP de confirmação, o login Google real e a recuperação de senha em
  produção ainda não foram testados com uma sessão real.

## Estado de lançamento remoto

Consulta somente leitura de `commercial.launch_settings`:

```text
billing_enabled=true
free_access_enabled=true
founder_limit=50
```

Esse estado não é o estado final de abertura. A ativação pública exige uma
decisão separada, teste concluído e mudança controlada para cobrança habilitada,
acesso promocional desabilitado e limite de novos fundadores igual a zero.

Os nomes dos secrets comerciais existem no projeto remoto; seus valores não
foram expostos nem registrados. A última evidência de homologação continua
indicando incompatibilidade entre credencial de produção e ambiente de teste
do Mercado Pago. Portanto, não há prova atual de compra aprovada em produção.

## Advisors atuais

Avisos de segurança:

- `commercial.activate_device(...)` e `commercial.start_trial()` são
  `SECURITY DEFINER` executáveis por usuários autenticados. As funções verificam
  `auth.uid()` e possuem `search_path` fixo, mas o acesso deve receber revisão
  formal antes da abertura.
- A proteção contra senhas vazadas está desativada.
- O projeto possui poucas opções de MFA configuradas.

Avisos de desempenho: três índices comerciais aparecem como não utilizados;
são informativos e não bloqueiam a primeira beta, mas devem ser reavaliados
com tráfego real.

O `cargo audit` local terminou com código zero, mas registrou 19 avisos
transitivos de manutenção/segurança, incluindo bindings GTK3 sem manutenção e
`event-listener` com advisory de soundness. Não há correção segura por troca
especulativa antes da beta; a atualização coordenada da cadeia Tauri/keyring
deve entrar no ciclo de manutenção seguinte.

## Correções locais já realizadas

- Runtime de áudio persistente com recuperação automática quando a saída padrão
  muda, incluindo Bluetooth para alto-falante do notebook sem reiniciar.
- Confirmação do enqueue somente depois da entrada no mixer e teste determinístico
  da corrida de confirmação.
- Perfil sonoro de novo tópico mantido distinto; os sons existentes não foram
  substituídos.
- Conversão de pixels compatível com Clippy/Rust estável atual.
- Recuperação de senha no aplicativo e no portal, com callback HTTPS estável,
  validação de senha e mensagens controladas.
- O atualizador de início aguarda confirmação explícita e interrompe a
  instalação diante de falha inesperada ao salvar documentos.
- A landing apresenta os quatro atalhos padrão com keycaps visuais: `Alt + A`,
  `Alt + S`, `Alt + Q` e `Alt + Z`.
- A atualização normal de acesso consulta a entitlement própria em modo de
  leitura; a provisão de trial, dispositivo e licença não é repetida a cada
  foco ou retorno ao aplicativo.
- O aplicativo cria e persiste o `orderId` antes de abrir o portal, que o
  reutiliza após o login para permitir reconciliação do pagamento.
- Erros desconhecidos de autenticação, cobrança e assinatura são convertidos
  em mensagens seguras antes de chegar à interface.
- Validação web atual: 37 arquivos e 183 testes, lint e build aprovados.
- Validação Rust atual: 76 testes, fmt e Clippy local aprovados.

## Portões que ainda exigem intervenção humana

1. Revisar este branch e autorizar o push para o GitHub.
2. Confirmar CI verde no commit atual e decidir o merge do PR.
3. Configurar/homologar SMTP e Google OAuth no painel e testar uma conta real.
4. Corrigir as credenciais do Mercado Pago no ambiente de teste e executar o
   ciclo mensal/anual, aprovado, pendente, recusado, webhook idempotente,
   cancelamento, reativação, estorno e chargeback.
5. Aprovar e aplicar os flags finais de lançamento somente depois da
   homologação.
6. Revisar os avisos de segurança do Supabase, habilitar proteção contra
   senhas vazadas e decidir a política de MFA.
7. Aprovar Termos, Privacidade, cancelamento/reembolso e obrigações fiscais.
8. Publicar a release assinada beta.10, testar o updater partindo da beta.7 e
   confirmar a instalação limpa.
9. Testar fisicamente Bluetooth, alto-falantes do notebook, troca de saída sem
   reiniciar e reconexão, além do fluxo de cópia bem-sucedida/silenciosa em
   caso de falha.
10. Só depois liberar os CTAs de compra e iniciar publicidade.
