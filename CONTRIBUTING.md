# Contribuindo com o ResumoSelect

Obrigado pelo interesse em contribuir com o **ResumoSelect**! Este projeto é 100% gratuito e open source sob a [Licença MIT](LICENSE).

## Como contribuir

Você pode ajudar de várias formas:

- **Reportar bugs:** abra uma issue usando o modelo *Relatar um problema* descrevendo o passo a passo para reproduzir e sua versão do Windows.
- **Sugerir melhorias:** abra uma issue com o modelo *Sugerir melhoria* explicando o cenário de estudo beneficiado.
- **Enviar código (Pull Requests):** correções de bugs, melhorias de acessibilidade, desempenho, OCR ou exportação.

## Ambiente de desenvolvimento (Windows)

1. Instale **Node.js 22+**, **Rust (`rustup`)** e o **Visual Studio Build Tools (C++)**.
2. Clone o repositório e instale as dependências:
   ```powershell
   npm ci
   ```
3. Antes de abrir um Pull Request, garanta que toda a suíte de validação passe sem avisos:
   ```powershell
   npm run validate
   npm run verify:public
   ```

## Diretrizes de código

- Mantenha alterações focadas e acompanhadas de testes automatizados (Vitest para TypeScript/React e `cargo test` para Rust).
- Nunca inclua credenciais, chaves privadas ou arquivos `.env` em commits.
- Preserve o foco **offline-first** e **100% gratuito** (sem anúncios, telemetria invasiva ou recursos pagos).
