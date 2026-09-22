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
  return '<header class="public-header"><div class="public-header-inner"><a class="public-brand" href="/" aria-label="ResumoSelect, início"><span class="public-brand-mark"><img src="/app-icon.png" width="36" height="36" alt=""></span><span class="public-brand-copy"><strong>ResumoSelect</strong><small>Seu estudo, no controle</small></span></a><nav class="public-nav" aria-label="Navegação institucional"><a href="/#preco">Planos</a><a href="/privacidade">Privacidade</a><a class="public-nav-account" href="/#/criar-conta">Começar grátis</a></nav></div></header>'
}

function publicFooter() {
  return '<footer class="public-footer"><div class="public-footer-inner"><div class="public-footer-brand"><a class="public-brand public-brand-footer" href="/" aria-label="ResumoSelect, início"><span class="public-brand-mark"><img src="/app-icon.png" width="30" height="30" alt=""></span><span class="public-brand-copy"><strong>ResumoSelect</strong><small>Documentação pública</small></span></a><p>Informações claras para usar o aplicativo com segurança.</p></div><nav class="public-footer-links" aria-label="Links institucionais"><a href="/privacidade">Privacidade</a><a href="/termos">Termos de Uso</a><a href="mailto:felipecabraw@gmail.com">felipecabraw@gmail.com</a></nav><div class="public-footer-cookie"><span>Este site utiliza cookies.</span><button class="public-cookie-button" type="button" data-cookie-preferences>Configurar cookies</button></div></div></footer>'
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
        { file: 'termos.html', path: '/termos', title: 'Termos de Uso | ResumoSelect', description: 'Conheça as condições de acesso, período gratuito, planos, pagamentos e suporte do ResumoSelect.', body: renderLegalMarkdown(readFileSync('TERMS.md', 'utf8')) },
        { file: 'obrigado.html', path: '/obrigado', title: 'Obrigado por escolher o ResumoSelect', description: 'Continue seu estudo com o ResumoSelect para Windows. Baixe o aplicativo e acompanhe seu acesso na área da conta.', body: '<p class="public-kicker">Sua área de estudo começa aqui</p><h1>Pronto para criar seu próximo resumo?</h1><p>Baixe o ResumoSelect para Windows 10 ou 11, instale o aplicativo e entre com sua conta. Seus documentos permanecem no computador.</p><div class="public-actions"><a class="public-primary" href="https://github.com/felipecabraw/resumoselect-releases/releases/latest" rel="noreferrer">Baixar para Windows</a><a href="/#/conta">Acessar minha conta</a></div><p class="public-small">Fez um pagamento? Confira o status na sua conta. Esta página, por si só, não confirma uma compra.</p>' },
        { file: '404.html', path: '/404.html', title: 'Página não encontrada | ResumoSelect', description: 'Esta página não está disponível. Volte ao início do ResumoSelect ou fale com o suporte.', body: '<p>Erro 404</p><h1>Esta página não foi encontrada.</h1><p>O endereço pode ter mudado ou estar incompleto.</p><p><a class="public-primary" href="/">Voltar ao início</a></p>' },
      ]
      for (const page of pages) {
        const head = source.slice(source.indexOf('<head>') + 6, source.indexOf('</head>'))
          .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(page.title)}</title>`)
          .replace(/(<meta\s+name="description"\s+content=")[^"]*/, `$1${escape(page.description)}`)
          .replace(/(<meta property="og:title" content=")[^"]*/, `$1${escape(page.title)}`)
          .replace(/(<meta\s+property="og:description"\s+content=")[^"]*/, `$1${escape(page.description)}`)
          .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${escape(page.title)}`)
          .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${escape(page.description)}`)
          .replace(/(<link rel="canonical" href=")[^"]*/, `$1${origin}${page.path}`)
          .replace(/(<meta property="og:url" content=")[^"]*/, `$1${origin}${page.path}`)
          .replace(/(<meta name="robots" content=")[^"]*/, `$1${page.file === '404.html' ? 'noindex, follow' : 'index, follow'}`)
        this.emitFile({ type: 'asset', fileName: page.file, source: `<!doctype html><html lang="pt-BR"><head>${head}<style>${css}</style></head><body class="public-page" data-public-page>${publicHeader()}<main class="public-article">${page.body}</main>${publicFooter()}</body></html>` })
      }
    },
  }
}
