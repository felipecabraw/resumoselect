# ResumoSelect — vídeo de lançamento social

## Direção

Vídeo vertical 9:16, 1080 × 1920 px, 20 segundos, para Reels, TikTok e Shorts.
O vídeo apresenta o ResumoSelect como uma bancada de estudo local: capturar,
organizar e finalizar no mesmo fluxo. O material usa os prints reais da landing
page capturada em `capture/assets/`; não é uma interface inventada.

## Ideia central

**Seu resumo. Seu ritmo.**

O primeiro movimento cria identificação com quem alterna entre janelas. O segundo
mostra o produto em ação. O terceiro prova os benefícios concretos (OCR local,
organização e exportação). O último fecha com o convite de sete dias grátis.

## Sistema visual capturado

- Fundo: `#0d171d` (landing-bg)
- Superfície: `#111f26` (landing-surface)
- Superfície forte: `#17272e` (landing-surface-strong)
- Texto principal: `#edf5f3` (landing-ink)
- Texto secundário: `#a7b8b5` (landing-muted)
- Linha: `#2b4147` (landing-line)
- Acento: `#4fc2b2` (landing-accent)
- Acento claro: `#71d8cb` (landing-accent-dark)
- Acento suave: `#173d3a` (landing-accent-soft)
- Texto sobre acento: `#0d171d` (landing-on-accent)
- Azul-navy de profundidade: `#091116`
- Raio padrão: 18px; raios menores: 10–14px

## Tipografia

Usar os arquivos capturados `NotoSans-Regular.ttf` e `NotoSans-Bold.ttf` para
texto de interface e legendas. Títulos usam Noto Sans Bold com tracking negativo
moderado (`-0.045em`) e no máximo três linhas. Eyebrows usam caixa alta,
`letter-spacing: 0.16em`, 16–18 px. Números e metadados usam Cascadia Mono,
com fallback monoespaçado do sistema.

## Composição

O palco é sempre preenchido, com margem segura de 72 px nas laterais e 150 px
no topo/rodapé. Cada cena é um bloco editorial único, não uma pilha de cards
aninhados. Os prints do produto ficam em molduras com linha de 1 px, sombra
longa e pequena rotação; a rotação cria profundidade sem esconder o conteúdo.

## Ritmo e motion

- Entrada de cada cena: fade + deslocamento vertical curto (`fromTo`, seek-safe).
- Transição entre cenas: crossfade com leve blur, seguida de deslocamento lateral.
- Texto de benefício: reveal por palavra ou por linha, nunca uma máquina de
  escrever lenta demais.
- Print do app: entrada em escala 0.94 → 1.0 e punch-in único para destacar a
  área de trabalho.
- O selo “7 DIAS GRÁTIS” faz uma única entrada com overshoot e permanece estável.
- Não usar movimento contínuo, `repeat:-1`, `Math.random`, filtros pesados ou
  duas animações transformando o mesmo elemento ao mesmo tempo.

## Cenas

1. **Hook (0–4,4 s)** — “O melhor resumo é o que você constrói.”; favicon e
   print do app entram sobre a malha escura.
2. **Fluxo (4,1–9,3 s)** — captura, organização e finalização na mesma área de
   trabalho, usando o screenshot real do produto.
3. **Provas (9,0–14,8 s)** — OCR local, DOCX/PDF, computador e sete dias grátis
   em uma grade arejada com microícones lineares.
4. **CTA (14,5–20 s)** — logo, promessa curta e botão “Baixar grátis para
   Windows”, com o endereço da landing page como rodapé.

## Acessibilidade e exportação

Texto em português, contraste AA sobre o fundo capturado, legendas grandes no
terço inferior sem cobrir a interface. Exportar H.264, 1080 × 1920, 30 fps,
com áudio AAC quando a narração estiver disponível.

## Evitar

Não usar Inter, gradientes neon, mockups de celular genéricos, logos de outras
marcas, texto minúsculo, screenshots inventados, excesso de ornamentos ou
copy diferente da proposta da landing page.
