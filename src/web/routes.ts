export type WebPlan = 'monthly' | 'annual'

export type WebRoute = {
  name: 'home' | 'auth' | 'checkout' | 'account' | 'callback'
  plan: WebPlan | null
}

function planFrom(value: string | null): WebPlan | null {
  return value === 'monthly' || value === 'annual' ? value : null
}

export function parseWebRoute(hash: string): WebRoute {
  const normalized = hash.startsWith('#/') ? hash.slice(2) : ''
  const [path, queryString = ''] = normalized.split('?', 2)
  const query = new URLSearchParams(queryString)
  const plan = planFrom(query.get('plan'))
  switch (path) {
    case 'entrar':
    case 'criar-conta':
      return { name: 'auth', plan }
    case 'assinar':
      return { name: 'checkout', plan }
    case 'conta':
      return { name: 'account', plan: null }
    case 'auth/callback':
      return { name: 'callback', plan }
    default:
      return { name: 'home', plan: null }
  }
}
