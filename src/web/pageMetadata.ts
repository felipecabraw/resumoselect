export function updatePortalMetadata() {
  const path = location.pathname
  const route = location.hash.split('?')[0]
  const names: Record<string, string> = { '#/entrar': 'Entrar', '#/criar-conta': 'Criar conta', '#/conta': 'Minha conta', '#/assinar': 'Escolha seu plano', '#/auth/callback': 'Concluir acesso' }
  const name = path === '/auth/callback' ? 'Concluir acesso' : names[route] ?? (route.startsWith('#/') && route !== '#/inicio' ? 'Página não encontrada' : undefined)
  document.title = name ? `${name} | ResumoSelect` : 'ResumoSelect | Capture, organize e exporte'
  const description = name ? `${name} no ResumoSelect. Gerencie seu acesso e sua assinatura com segurança.` : 'Capture textos e imagens sem interromper seu estudo. Organize por tópicos e exporte resumos em Word ou PDF.'
  document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title)
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', description)
  document.querySelector('meta[name="twitter:title"]')?.setAttribute('content', document.title)
  document.querySelector('meta[name="twitter:description"]')?.setAttribute('content', description)
  document.querySelector('meta[name="robots"]')?.setAttribute('content', name || location.search ? 'noindex, nofollow' : 'index, follow')
}
