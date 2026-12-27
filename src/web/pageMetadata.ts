export function updatePortalMetadata() {
  const path = location.pathname
  const route = location.hash.split('?')[0]
  const names: Record<string, string> = { '#/entrar': 'Entrar', '#/criar-conta': 'Criar conta', '#/conta': 'Minha conta', '#/admin': 'Painel do criador', '#/auth/callback': 'Concluir acesso' }
  const name = path === '/auth/callback' ? 'Concluir acesso' : names[route] ?? (route.startsWith('#/') && route !== '#/inicio' ? 'Página não encontrada' : undefined)
  document.title = name ? `${name} | ResumoSelect` : 'ResumoSelect — Do PDF ao seu resumo no Windows'
  const description = name
    ? `${name} na Área do aluno do ResumoSelect para sincronizar seus resumos com segurança.`
    : 'Selecione trechos com Alt + A, organize por tópicos sem sair da leitura e exporte em Word (.docx) ou PDF. Gratuito para Windows 10 e 11.'
  document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title)
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)
  document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', document.title)
  document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description)
  document.querySelector('meta[name="robots"]')?.setAttribute('content', name || location.search ? 'noindex, nofollow' : 'index, follow')
}
