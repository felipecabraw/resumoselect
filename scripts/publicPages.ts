import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

const origin = 'https://resumoselect.vercel.app'
function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
function inline(text: string): string {
  return escape(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>')
}
export function renderLegalMarkdown(markdown: string): string {
  return markdown.trim().split(/\r?\n\s*\r?\n/).map(block => {
    const heading = /^(#{1,3}) (.+)$/.exec(block)
    if (heading) return `<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`
    if (block.startsWith('- ')) return `<ul>${block.split(/\r?\n(?=- )/).map(item => `<li>${inline(item.replace(/^- /, '').replace(/\r?\n\s*/g, ' '))}</li>`).join('')}</ul>`
    return `<p>${inline(block.replace(/\r?\n/g, ' '))}</p>`
  }).join('\n')
}

function publicHeader() {
  return '<header class="public-header"><div class="public-header-inner"><a class="public-brand" href="/" aria-label="ResumoSelect, início"><span class="public-brand-mark"><img src="/app-icon.png" width="36" height="36" alt=""></span><span class="public-brand-copy"><strong>ResumoSelect</strong><small>Gratuito · Licença MIT</small></span></a><nav class="public-nav" aria-label="Navegação institucional"><a href="/#recursos">Recursos</a><a href="/#apoiar">Apoiar via Pix</a><a href="/privacidade">Privacidade</a><a class="public-nav-account" href="https://github.com/felipecabraw/resumoselect/releases/latest" rel="noreferrer">Baixar grátis</a></nav></div></header>'
}

function publicFooter() {
  return '<footer class="public-footer"><div class="public-footer-inner"><div class="public-footer-brand"><a class="public-brand public-brand-footer" href="/" aria-label="ResumoSelect, início"><span class="public-brand-mark"><img src="/app-icon.png" width="30" height="30" alt=""></span><span class="public-brand-copy"><strong>ResumoSelect</strong><small>Desenvolvido por @servidor_ia_br</small></span></a><p>Software gratuito e de código aberto sob Licença MIT.</p></div><nav class="public-footer-links" aria-label="Links institucionais"><a href="/privacidade">Privacidade</a><a href="/termos">Termos e Licença MIT</a><a href="/#apoiar">Apoiar via Pix</a></nav><div class="public-footer-cookie"><span>Este site utiliza cookies.</span><button class="public-cookie-button" type="button" data-cookie-preferences>Configurar cookies</button></div></div></footer>'
}

export function publicPages(): Plugin {
  return {
    name: 'resumoselect-public-pages', enforce: 'post',
    generateBundle(_, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') throw new Error('Missing Vite index.html')
      const source = String(index.source)
      const css = readFileSync('src/web/public.css', 'utf8')
      const pages = [
        { file: 'privacidade.html', path: '/privacidade', title: 'Política de Privacidade | ResumoSelect', description: 'Saiba como o ResumoSelect trata dados de conta, documentos locais, cookies opcionais e solicitações de privacidade.', body: renderLegalMarkdown(readFileSync('PRIVACY.md', 'utf8')) },
        { file: 'termos.html', path: '/termos', title: 'Termos de Uso e Licença MIT | ResumoSelect', description: 'Conheça a Licença MIT e as condições de uso gratuito do ResumoSelect, desenvolvido por @servidor_ia_br.', body: renderLegalMarkdown(readFileSync('TERMS.md', 'utf8')) },
        { file: 'obrigado.html', path: '/obrigado', title: 'Obrigado por baixar o ResumoSelect', description: 'Continue seus estudos com o ResumoSelect gratuito para Windows (Licença MIT).', body: '<p class="public-kicker">Gratuito · Licença MIT</p><h1>Pronto para criar seu próximo resumo?</h1><p>Baixe o ResumoSelect para Windows 10 ou 11 e comece imediatamente sem planos ou cadastros obrigatórios. Se o aplicativo ajudar nos seus estudos, você pode contribuir via Pix.</p><div class="public-actions"><a class="public-primary" href="https://github.com/felipecabraw/resumoselect/releases/latest" rel="noreferrer">Baixar para Windows</a><a href="/#apoiar">Apoiar via Pix</a></div><p class="public-small">Desenvolvido por @servidor_ia_br · Código aberto sob Licença MIT.</p>' },
        { file: '404.html', path: '/404.html', title: 'Página não encontrada | ResumoSelect', description: 'Esta página não está disponível. Volte ao início do ResumoSelect ou fale com o suporte.', body: '<p>Erro 404</p><h1>Esta página não foi encontrada.</h1><p>O endereço pode ter mudado ou estar incompleto.</p><p><a class="public-primary" href="/">Voltar ao início</a></p>' },
      ]
      for (const page of pages) {
        const head = source.slice(source.indexOf('<head>') + 6, source.indexOf('</head>'))
          .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(page.title)}</title>`)
          .replace(/(<meta\s+name="description"\s+content=")[^"]*/, `$1${escape(page.description)}`)
          .replace(/(<meta\s+property="og:title"\s+content=")[^"]*/, `$1${escape(page.title)}`)
          .replace(/(<meta\s+property="og:description"\s+content=")[^"]*/, `$1${escape(page.description)}`)
          .replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*/, `$1${escape(page.title)}`)
          .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*/, `$1${escape(page.description)}`)
          .replace(/(<link rel="canonical" href=")[^"]*/, `$1${origin}${page.path}`)
          .replace(/(<meta property="og:url" content=")[^"]*/, `$1${origin}${page.path}`)
          .replace(/(<meta name="robots" content=")[^"]*/, `$1${page.file === '404.html' ? 'noindex, follow' : 'index, follow'}`)
        this.emitFile({ type: 'asset', fileName: page.file, source: `<!doctype html><html lang="pt-BR"><head>${head}<style>${css}</style></head><body class="public-page" data-public-page>${publicHeader()}<main class="public-article">${page.body}</main>${publicFooter()}</body></html>` })
      }
    },
  }
}
