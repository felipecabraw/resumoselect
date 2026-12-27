import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'

const root = process.cwd()
const appIconBase64 = readFileSync(resolve(root, 'public/app-icon.png')).toString('base64')
const geistFontBase64 = readFileSync(resolve(root, 'public/fonts/geist-latin-wght-normal.woff2')).toString('base64')

const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'GeistOG';
    src: url(data:font/woff2;base64,${geistFontBase64}) format('woff2');
    font-weight: 100 900;
    font-style: normal;
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    font-family: 'GeistOG', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
    background: #041514;
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
  }

  .card {
    position: relative;
    width: 1200px;
    height: 630px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 50px 58px;
    background:
      radial-gradient(640px 520px at 78% 48%, rgba(20, 184, 166, 0.22) 0%, rgba(13, 148, 136, 0.08) 42%, transparent 72%),
      radial-gradient(540px 440px at 18% 24%, rgba(15, 118, 110, 0.22) 0%, transparent 66%),
      linear-gradient(135deg, #061f1d 0%, #041514 52%, #030e0f 100%);
  }

  /* Subtle precision dot-matrix grid matching the brand identity */
  .dot-grid {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(94, 234, 212, 0.14) 1.25px, transparent 1.25px);
    background-size: 26px 26px;
    mask-image: radial-gradient(ellipse 88% 84% at 52% 50%, rgba(0, 0, 0, 0.85) 35%, rgba(0, 0, 0, 0.12) 100%);
    pointer-events: none;
  }

  /* Crisp subtle inner perimeter frame */
  .inner-frame {
    position: absolute;
    inset: 14px;
    border-radius: 20px;
    border: 1px solid rgba(94, 234, 212, 0.12);
    pointer-events: none;
  }

  /* Top subtle emerald highlight beam */
  .top-beam {
    position: absolute;
    top: 0;
    left: 180px;
    right: 180px;
    height: 2px;
    background: linear-gradient(90deg, transparent 0%, rgba(94, 234, 212, 0.55) 50%, transparent 100%);
  }

  /* Left Column: Brand + Headline + Action Pillars */
  .left {
    position: relative;
    z-index: 2;
    width: 530px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 24px;
  }

  .brand-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .app-icon-wrap {
    width: 56px;
    height: 56px;
    border-radius: 15px;
    padding: 2px;
    background: linear-gradient(145deg, rgba(94, 234, 212, 0.45), rgba(13, 148, 136, 0.15));
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45), 0 0 24px rgba(20, 184, 166, 0.2);
    flex-shrink: 0;
  }

  .app-icon-wrap img {
    width: 100%;
    height: 100%;
    border-radius: 13px;
    display: block;
    object-fit: cover;
  }

  .brand-meta {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .brand-name {
    font-size: 31px;
    font-weight: 760;
    color: #f8fafc;
    letter-spacing: -0.03em;
    line-height: 1;
  }

  .brand-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    width: fit-content;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(20, 184, 166, 0.14);
    border: 1px solid rgba(94, 234, 212, 0.28);
    color: #79f2de;
    font-size: 11.5px;
    font-weight: 680;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .brand-pill-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 8px #34d399;
  }

  .headline-block {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  h1 {
    font-size: 66px;
    font-weight: 820;
    line-height: 1.02;
    letter-spacing: -0.042em;
    color: #ffffff;
  }

  .headline-accent {
    position: relative;
    display: inline-block;
    color: #63e6ce;
    padding-bottom: 10px;
  }

  .headline-accent::after {
    content: '';
    position: absolute;
    left: 2px;
    right: 6px;
    bottom: 0;
    height: 7px;
    border-radius: 999px;
    background: linear-gradient(90deg, rgba(45, 212, 191, 0.78) 0%, rgba(20, 184, 166, 0.32) 100%);
  }

  .rhythm {
    margin-top: 4px;
    display: flex;
    align-items: center;
    gap: 13px;
    font-size: 14.5px;
    font-weight: 620;
    letter-spacing: 0.22em;
    color: #b7dfd8;
    text-transform: uppercase;
  }

  .rhythm .slash {
    color: #2dd4bf;
    font-weight: 700;
    opacity: 0.85;
  }

  .subcopy {
    font-size: 17.5px;
    line-height: 1.48;
    color: rgba(226, 241, 238, 0.78);
    max-width: 470px;
    font-weight: 430;
  }

  .feature-chips {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 10px;
    margin-top: 2px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 13px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.055);
    border: 1px solid rgba(148, 226, 213, 0.18);
    color: #e2f5f2;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .chip svg {
    width: 15px;
    height: 15px;
    color: #5eead4;
    flex-shrink: 0;
  }

  /* Right Column: Tilted Document Capture Visual + 3D Keycaps */
  .right {
    position: relative;
    z-index: 2;
    width: 528px;
    height: 492px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  /* Subtle background secondary card for layered depth */
  .doc-card-back {
    position: absolute;
    top: 38px;
    left: 22px;
    width: 486px;
    height: 368px;
    border-radius: 22px;
    background: rgba(16, 185, 129, 0.08);
    border: 1px solid rgba(94, 234, 212, 0.18);
    transform: rotate(3.2deg);
  }

  .doc-card {
    position: relative;
    width: 492px;
    padding: 26px 28px 28px;
    border-radius: 22px;
    background: #ffffff;
    color: #0f172a;
    transform: rotate(-2deg) translateY(-4px);
    box-shadow:
      0 32px 68px rgba(0, 0, 0, 0.54),
      0 8px 20px rgba(0, 0, 0, 0.25),
      inset 0 1px 0 rgba(255, 255, 255, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.85);
  }

  .doc-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid #e2e8f0;
  }

  .doc-topic {
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 12px;
    font-weight: 760;
    letter-spacing: 0.16em;
    color: #475569;
    text-transform: uppercase;
  }

  .doc-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #14b8a6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.18);
  }

  .doc-page-tag {
    font-size: 11px;
    font-weight: 650;
    color: #64748b;
    background: #f1f5f9;
    padding: 3px 9px;
    border-radius: 6px;
  }

  .doc-body {
    font-size: 13.6px;
    line-height: 1.66;
    color: #1e293b;
    text-align: justify;
    font-weight: 430;
  }

  .doc-body p + p {
    margin-top: 10px;
  }

  .doc-body strong {
    font-weight: 730;
    color: #0f172a;
  }

  .selection {
    background: rgba(59, 130, 246, 0.26);
    color: #0f172a;
    padding: 1.5px 2px;
    border-radius: 3px;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  .caret {
    display: inline-block;
    width: 2px;
    height: 15px;
    background: #2563eb;
    vertical-align: -2px;
    margin-left: 1px;
    border-radius: 2px;
  }

  /* Floating Live Captured Toast at top-right */
  .captured-toast {
    position: absolute;
    top: 0;
    right: 6px;
    z-index: 4;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 10px 15px;
    border-radius: 13px;
    background: rgba(6, 35, 32, 0.96);
    border: 1px solid rgba(94, 234, 212, 0.45);
    box-shadow: 0 16px 34px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(4, 21, 20, 0.6);
    color: #ecfdf5;
    font-size: 13px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  .captured-check {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #10b981;
    color: #042f2e;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 900;
    box-shadow: 0 0 12px rgba(16, 185, 129, 0.55);
  }

  .captured-sub {
    color: #6ee7b7;
    font-size: 11px;
    font-weight: 600;
    margin-left: 2px;
    opacity: 0.92;
  }

  /* Tactile 3D Mechanical Keycaps (Alt + A) */
  .keycaps {
    position: absolute;
    right: 12px;
    bottom: 6px;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 11px;
  }

  .key {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 68px;
    min-width: 68px;
    padding: 0 22px;
    border-radius: 15px;
    background: linear-gradient(180deg, #ffffff 0%, #edf4f3 100%);
    color: #0f2523;
    font-size: 28px;
    font-weight: 760;
    letter-spacing: -0.02em;
    border: 1px solid rgba(15, 37, 35, 0.16);
    border-bottom: 6px solid #a8bebc;
    box-shadow:
      0 18px 34px rgba(0, 0, 0, 0.48),
      0 -6px 18px rgba(4, 21, 20, 0.2),
      inset 0 2px 0 #ffffff;
  }

  .key-alt {
    min-width: 100px;
    transform: rotate(-1.5deg);
  }

  .key-a {
    min-width: 72px;
    transform: rotate(2deg);
    background: linear-gradient(180deg, #e6fffa 0%, #99f6e4 100%);
    border-color: rgba(13, 148, 136, 0.28);
    border-bottom-color: #14b8a6;
    color: #042f2e;
  }

  .key-plus {
    font-size: 26px;
    font-weight: 700;
    color: #5eead4;
    text-shadow: 0 0 14px rgba(94, 234, 212, 0.65);
  }

  /* Subtle bottom-left URL anchor */
  .url-badge {
    position: absolute;
    left: 16px;
    bottom: 18px;
    z-index: 4;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 13px;
    border-radius: 999px;
    background: rgba(4, 21, 20, 0.9);
    border: 1px solid rgba(94, 234, 212, 0.26);
    color: #99d5cc;
    font-size: 12.5px;
    font-weight: 600;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
  }

  .url-badge strong {
    color: #5eead4;
    font-weight: 700;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="dot-grid"></div>
    <div class="top-beam"></div>
    <div class="inner-frame"></div>

    <div class="left">
      <div class="brand-row">
        <div class="app-icon-wrap">
          <img src="data:image/png;base64,${appIconBase64}" alt="ResumoSelect" />
        </div>
        <div class="brand-meta">
          <div class="brand-name">ResumoSelect</div>
          <div class="brand-pill">
            <span class="brand-pill-dot"></span>
            Gratuito · Windows 10 &amp; 11
          </div>
        </div>
      </div>

      <div class="headline-block">
        <h1>
          Do PDF ao<br />
          <span class="headline-accent">seu resumo.</span>
        </h1>
        <div class="rhythm">
          <span>SELECIONE</span>
          <span class="slash">/</span>
          <span>ORGANIZE</span>
          <span class="slash">/</span>
          <span>EXPORTE</span>
        </div>
      </div>

      <p class="subcopy">
        Capture textos e gráficos sem sair da leitura, organize por tópicos e gere seu resumo pronto em Word ou PDF.
      </p>

      <div class="feature-chips">
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          Word (.docx) &amp; PDF
        </span>
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
          OCR &amp; Recorte
        </span>
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          Licença MIT
        </span>
      </div>
    </div>

    <div class="right">
      <div class="doc-card-back"></div>

      <div class="captured-toast">
        <span class="captured-check">✓</span>
        <span>Capturado para o resumo</span>
        <span class="captured-sub">· Tópico 01</span>
      </div>

      <div class="doc-card">
        <div class="doc-header">
          <span class="doc-topic">
            <span class="doc-dot"></span>
            Direito Processual Penal
          </span>
          <span class="doc-page-tag">PDF · Leitura ativa</span>
        </div>
        <div class="doc-body">
          <p>
            disciplinam a persecução penal para a solução das lides penais. Ele surge a partir de um
            <strong>conflito de interesses</strong>: de um lado, o <strong>Estado</strong>, ente soberano com o poder de ditar regras e o direito de punir (<em>jus puniendi</em>) para manter a paz e proteger bens jurídicos; de outro, o <strong>indivíduo</strong> apontado como infrator, exercendo seu direito de defesa para garantir sua liberdade.
            <span class="selection">É um ramo do <strong>direito público</strong> que estabelece as regras para que o Poder Judiciário aplique o direito penal ao caso concreto após uma acusação formal.<span class="caret"></span></span>
          </p>
          <p>
            A <strong>finalidade</strong> do processo penal é permitir a <strong>proteção dos bens jurídicos relevantes</strong> e assegurar a efetiva aplicação da lei penal sob o devido processo legal.
          </p>
        </div>
      </div>

      <div class="url-badge">
        Baixe grátis · <strong>resumoselect.vercel.app</strong>
      </div>

      <div class="keycaps">
        <span class="key key-alt">Alt</span>
        <span class="key-plus">+</span>
        <span class="key key-a">A</span>
      </div>
    </div>
  </div>
</body>
</html>`

async function launchBrowser() {
  for (const options of [{ channel: 'msedge' }, { channel: 'chrome' }, {}]) {
    try {
      return await chromium.launch(options)
    } catch {
      // Try next installed browser channel
    }
  }
  throw new Error('Nenhum navegador Chromium/Edge disponível para renderizar a imagem OG.')
}

export async function generateOgImage() {
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 2,
    })
    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    const pngBuffer = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: 1200, height: 630 },
    })

    const baselineJpeg = await sharp(pngBuffer)
      .resize(1200, 630, { kernel: 'lanczos3' })
      .jpeg({ quality: 90, progressive: false })
      .toBuffer()

    const sharePath = resolve(root, 'public/landing/resumoselect-share-v2.jpg')
    const legacyPath = resolve(root, 'public/landing/resumoselect-og.jpg')
    writeFileSync(sharePath, baselineJpeg)
    writeFileSync(legacyPath, baselineJpeg)

    const meta = await sharp(sharePath).metadata()
    console.log(
      `Generated ${sharePath} & ${legacyPath} (${meta.width}x${meta.height}, progressive=${meta.isProgressive}, ${baselineJpeg.length} bytes)`,
    )
  } finally {
    await browser.close()
  }
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}`) {
  await generateOgImage()
}
