export type WebPlan = 'monthly' | 'annual'

export type WebRoute = {
  name: 'home' | 'auth' | 'checkout' | 'account' | 'callback' | 'metrics' | 'admin' | 'notFound'
  plan: WebPlan | null
  orderId?: string
}

const checkoutOrderIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u

function planFrom(value: string | null): WebPlan | null {
  return value === 'monthly' || value === 'annual' ? value : null
}

export function parseWebRoute(hash: string): WebRoute {
  const normalized = hash.startsWith('#/') ? hash.slice(2) : ''
  const [path, queryString = ''] = normalized.split('?', 2)
  const query = new URLSearchParams(queryString)
  const plan = planFrom(query.get('plan'))
  const candidateOrderId = query.get('order')?.trim().toLowerCase()
  const orderId = candidateOrderId && checkoutOrderIdPattern.test(candidateOrderId)
    ? candidateOrderId
    : undefined
  switch (path) {
    case 'entrar':
    case 'criar-conta':
      return orderId ? { name: 'auth', plan, orderId } : { name: 'auth', plan }
    case 'assinar':
      return orderId ? { name: 'checkout', plan, orderId } : { name: 'checkout', plan }
    case 'conta':
      return { name: 'account', plan: null }
    case 'metricas':
      return { name: 'metrics', plan: null }
    case 'admin':
      return { name: 'admin', plan: null }
    case 'auth/callback':
      return { name: 'callback', plan }
    default:
      return { name: path === '' || path === 'inicio' ? 'home' : 'notFound', plan: null }
  }
}
