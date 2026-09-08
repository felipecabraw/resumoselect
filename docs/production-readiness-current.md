# Estado atual de prontidão para produção

Data da verificação: 08 de setembro de 2026

## Situação executiva

O ResumeSelect está configurado para operação comercial no projeto Supabase
`oembaepwgmpvonoxstdl`. A confirmação definitiva do Mercado Pago ainda depende
da primeira notificação assinada de um pagamento produtivo aprovado. Não é
necessário que o titular faça uma compra: a primeira venda de um cliente pode
servir como essa evidência, desde que seja acompanhada no painel e no banco.

## Configuração remota confirmada

- `commercial.launch_settings`: `billing_enabled=true`,
  `free_access_enabled=false` e `founder_limit=0`.
- Mercado Pago configurado para produção, com URL de notificação apontando para
  `mercado-pago-webhook` e eventos de pagamentos, Order e assinaturas ativos.
- A Edge Function `mercado-pago-webhook` está ativa, pública para Webhooks
  (`verify_jwt=false`) e continua protegida por assinatura HMAC.
- A landing e as mensagens de erro não apresentam mais o checkout como
  homologação.

## Segurança e acesso

- A migration `secure_service_only_commercial_rpcs` removeu a execução direta
  por usuários autenticados das operações privilegiadas de trial e dispositivo.
  As Edge Functions autenticam o usuário e executam RPCs exclusivas de serviço.
- A proteção contra senhas vazadas está habilitada para o login por e-mail.
- O alerta Supabase sobre RPCs `SECURITY DEFINER` executáveis por usuários
  autenticados foi eliminado.
- A política de MFA continua pendente: TOTP pode ser habilitado; SMS exige plano
  compatível. A decisão altera o fluxo de login e precisa ser definida pelo
  responsável pelo produto.

## Verificações locais de 08/09/2026

- Versões consistentes: `0.5.0-beta.10`.
- ESLint, build web e 195 testes da interface aprovados.
- 42 testes Deno do Mercado Pago aprovados.
- `cargo fmt`, 76 testes Rust e Clippy aprovados.

## Pendências antes da divulgação pública

1. Registrar a primeira entrega real e assinada do Mercado Pago com HTTP 200,
   pedido `approved` e licença emitida automaticamente.
2. Testar em produção cadastro, confirmação por e-mail, Google OAuth e
   recuperação de senha com uma conta comum.
3. Definir e, se aprovada, habilitar a política de MFA.
4. Publicar a release atual, testar instalação limpa e o atualizador a partir da
   beta pública anterior.
5. Revisar termos, privacidade, reembolso, suporte e obrigações fiscais antes
   de iniciar divulgação comercial.