# Checklist web — 10/09/2026

Escopo: implementação local aprovada. Produção ainda não promovida. A Vercel recusou a nova prévia com `Not authorized`; a conta reconhecida pelo CLI é `felipecabraw`.

| Requisito | Resultado |
|---|---|
| 404 personalizada | HTML próprio e fallback estático configurado na Vercel; hash desconhecido também mostra erro. HTTP remoto pendente de deploy. |
| CTA acima da dobra | Conferido em 390 × 844, além do CTA fixo móvel. |
| Title e description por página | Cinco HTMLs com metadados próprios; portal atualiza por rota; retornos de pagamento têm metadados e noindex. |
| Open Graph | JPEG real de 1200 × 630 com URL absoluta, metadados e texto alternativo. |
| Favicon | SVG existente vinculado às páginas. |
| robots e sitemap | Arquivos gerados no pacote; quatro páginas públicas no sitemap. |
| Alt text | Imagens informativas descritas e logos decorativos com alt vazio. |
| Mobile | Breakpoints existentes preservados; CTA fixo e consentimento revisados no celular. |
| Loading e erros | Estados existentes de autenticação/checkout preservados e regressões aprovadas. |
| Agradecimento | `/obrigado`, integrado ao CTA de download, sem conceder licença ou confirmar pagamento. |
| Privacidade e Termos | Páginas HTML acessíveis geradas a partir dos Markdown; fatos de renovação mensal e analytics atualizados. Revisão jurídica/fiscal detalhada continua adiada pelo proprietário. |
| Cookies | CookieConsent v3 em faixa responsiva de largura total, com texto pt-BR, aceitar/recusar, painel de preferências, revogação e limpeza automática dos cookies opcionais. |
| Analytics | Código GA4 implementado e testado. Falta ID `G-...`, configuração da propriedade e prova de pageview recebido. |
| Contato | E-mail existente `felipecabraw@gmail.com` preservado e acessível. Não foi inventado endereço físico/fiscal. |
| Compressão | Capturas de 1.069.724 bytes para 353.662 bytes em WebP, redução aproximada de 67%; originais preservados. |

## Evidência

- 41 arquivos / 201 testes aprovados na execução completa.
- Testes adicionais focados após restringir hashes aceitos: 4 arquivos / 9 testes aprovados.
- Build Vite e TypeScript aprovados; `verify:public` verifica HTMLs, metadados, OG, robots, sitemap e assets.
- Lint aprovado.
- Dependências de produção: `npm audit --omit=dev` sem vulnerabilidades. Há avisos preexistentes nas ferramentas de desenvolvimento (Vitest/Browserslist/baseline-browser-mapping); não foi feito upgrade major do runner nesta tarefa.
- Páginas de Privacidade e Agradecimento inspecionadas em 390 × 844; landing mostra CTA principal e CTA móvel fixo.

## Limites

Implementação não equivale a publicação nem a parecer jurídico. GA4 só pode ser declarado operacional após configurar o ID real e conferir a propriedade. A medição otimizada da propriedade deve ficar desativada conforme `ga4-setup.md`. O pagamento real continua reservado ao piloto controlado com cliente.
