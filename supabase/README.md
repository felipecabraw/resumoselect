# Fundação comercial do ResumoSelect

Este diretório contém somente o scaffold local da futura edição comercial.
Nenhum projeto Supabase remoto está vinculado e a integração com pagamentos
ainda não foi implementada.

## Responsabilidades atuais

- trial único de sete dias, iniciado no servidor;
- até dois dispositivos ativos por conta;
- emissão de licença offline por no máximo sete dias;
- assinatura Ed25519 da licença na Edge Function;
- RLS em todas as tabelas e escrita restrita ao `service_role`;
- documentos do usuário continuam exclusivamente locais.

As Edge Functions validam o token do usuário com `auth.getUser()`. A chave
administrativa e a chave privada de licenças são usadas somente no servidor.

## Validação local

Pré-requisitos: Deno 2 e, para os testes SQL, Docker.

```sh
deno task --config supabase/functions/deno.json check
deno task --config supabase/functions/deno.json test
supabase start
supabase db reset
supabase test db
```

O arquivo `.env.example` lista apenas nomes e valores fictícios. Nunca grave
uma chave real no repositório ou no executável Tauri.

## Implantação futura

Antes de qualquer implantação:

1. revisar a migration e executar os testes pgTAP localmente;
2. criar uma chave Ed25519 exclusiva para licenças, separada da chave do
   atualizador Tauri;
3. cadastrar os segredos pelas ferramentas seguras do Supabase;
4. configurar a lista exata de origens permitidas;
5. implantar migration e funções primeiro em um projeto de homologação;
6. executar os cenários de trial, limite de dispositivos, expiração e licença
   offline antes de promover para produção.

Mercado Pago, webhooks e concessão de assinaturas pagas pertencem a uma etapa
posterior.
