# Regras do projeto

## Supabase

- Use exclusivamente o projeto Supabase externo `oembaepwgmpvonoxstdl`.
- Nunca inicie, instale ou use Docker, WSL, `supabase start`, `--local`,
  `supabase db reset --local` ou `supabase test db` neste computador.
- Antes de uma migration, confira o projeto vinculado e rode
  `npx supabase db push --dry-run --linked`.
- Depois de uma alteração DDL autorizada, valide a migration remota, o catálogo
  SQL e os consultores de segurança e desempenho do Supabase.
- Não altere segredos, SMTP, configurações de Auth, Mercado Pago ou a ativação
  da cobrança sem autorização explícita do usuário.
