# GA4 do ResumoSelect

O código aceita `VITE_GA_MEASUREMENT_ID=G-XXXXXXXXXX`. Configure o identificador público do fluxo Web do ResumoSelect na Vercel e faça novo build. Não coloque credenciais da conta Google no repositório.

Na propriedade GA4, desative Medição otimizada (incluindo alterações de histórico, formulários, busca, cliques externos e downloads) para manter a coleta limitada aos pageviews públicos explícitos do código. Não ative Google Signals, User-ID nem personalização publicitária. O código já desativa os sinais publicitários.

O visitante escolhe entre aceitar e recusar cookies opcionais, com igual destaque. Antes de consentir, após recusar, sem ID válido ou em rotas privadas, a integração não carrega. Revogar desativa a propriedade e remove os cookies GA acessíveis do domínio; isso não apaga eventos já recebidos pelo Google. Alterações de escolha são sincronizadas entre abas. O app Windows não carrega analytics.

Não são medidos URLs com query string, callbacks ou páginas da conta. O pageview público remove fragmentos e referrer. O site funciona mesmo com armazenamento bloqueado ou falha de carregamento do Google.

## Prova de funcionamento

1. Configurar o ID no ambiente do deploy a validar, com Medição otimizada desativada na propriedade.
2. Abrir uma sessão nova: nenhuma solicitação ao Google deve ocorrer antes da escolha.
3. Recusar e navegar: manter zero solicitações de analytics.
4. Abrir Preferências de cookies e aceitar: confirmar um pageview em Tempo real/DebugView da propriedade correta.
5. Revogar: confirmar interrupção da coleta e limpeza de cookies GA.
6. Testar conta, checkout e recuperação: não enviar códigos, e-mails, pedidos nem eventos dessas rotas.

Sem o ID e a conferência no painel do GA4, a integração está implementada, mas a coleta real permanece não comprovada. O ID não é segredo.
