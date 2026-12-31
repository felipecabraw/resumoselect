import { getSupabaseClient } from './supabase'

export type StripeCheckoutPlan = 'monthly' | 'annual'

export const STRIPE_ACCOUNT_URL = 'https://resumoselect.vercel.app/#/conta'

export const OPEN_SOURCE_RESUMOS_NOTICE =
  'O recurso de resumos é 100% gratuito, ilimitado e open-source sob a Licença MIT.'

export const FREEMIUM_CLOSED_SOURCE_NOTICE =
  'A aplicação também oferece recursos opcionais Freemium Pro, pagos e de código fechado.'

export const FREEMIUM_INVITE_MESSAGE =
  'Gostou da aplicação? Desbloqueie os recursos freemium por um valor simbólico, ajude nosso projeto a continuar crescendo!'

export function resolveStripeReturnBaseUrl(origin = typeof window !== 'undefined' ? window.location.origin : ''): string {
  if (origin.startsWith('https://')) {
    return `${origin.replace(/\/+$/u, '')}/`
  }
  return 'https://resumoselect.vercel.app/'
}

export function isStripeCheckoutUiEnabled(): boolean {
  return String(import.meta.env.VITE_STRIPE_CHECKOUT_ENABLED ?? '').toLowerCase() === 'true'
}

export async function startStripeCheckout(plan: StripeCheckoutPlan): Promise<string> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase não configurado.')
  const returnUrl = resolveStripeReturnBaseUrl()
  const { data, error } = await supabase.functions.invoke('stripe-create-checkout', {
    body: { plan, returnUrl },
  })
  if (error || !data || typeof (data as { url?: unknown }).url !== 'string') {
    throw new Error(
      (data as { error?: { message?: string } } | null)?.error?.message
        ?? error?.message
        ?? 'Não foi possível iniciar o checkout Stripe agora.',
    )
  }
  return (data as { url: string }).url
}

export async function openStripeBillingPortal(): Promise<string> {
  const supabase = getSupabaseClient()
  if (!supabase) throw new Error('Supabase não configurado.')
  const returnUrl = `${resolveStripeReturnBaseUrl()}#/conta`
  const { data, error } = await supabase.functions.invoke('stripe-portal', {
    body: { returnUrl },
  })
  if (error || !data || typeof (data as { url?: unknown }).url !== 'string') {
    throw new Error(
      (data as { error?: { message?: string } } | null)?.error?.message
        ?? error?.message
        ?? 'Não foi possível abrir o portal de assinatura agora.',
    )
  }
  return (data as { url: string }).url
}
