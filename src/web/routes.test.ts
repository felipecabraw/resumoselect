import { describe, expect, it } from 'vitest'

import { parseWebRoute } from './routes'

describe('web portal routes', () => {
  it('parses the landing page, metrics and account routes', () => {
    expect(parseWebRoute('')).toEqual({ name: 'home', plan: null })
    expect(parseWebRoute('#/conta')).toEqual({ name: 'account', plan: null })
    expect(parseWebRoute('#/metricas')).toEqual({ name: 'metrics', plan: null })
    expect(parseWebRoute('#/admin')).toEqual({ name: 'admin', plan: null })
    expect(parseWebRoute('#/entrar?next=assinar&plan=annual')).toEqual({
      name: 'auth',
      plan: 'annual',
    })
  })

  it('only accepts known plans and routes', () => {
    expect(parseWebRoute('#/assinar?plan=monthly')).toEqual({ name: 'checkout', plan: 'monthly' })
    expect(parseWebRoute('#/assinar?plan=invalid')).toEqual({ name: 'checkout', plan: null })
    expect(parseWebRoute('#/unknown')).toEqual({ name: 'notFound', plan: null })
  })

  it('keeps only a valid checkout order id across the login redirect', () => {
    const orderId = '10000000-0000-4000-8000-000000000001'
    expect(parseWebRoute(`#/assinar?plan=annual&order=${orderId}`)).toEqual({
      name: 'checkout',
      plan: 'annual',
      orderId,
    })
    expect(parseWebRoute('#/assinar?plan=annual&order=not-an-order')).toEqual({
      name: 'checkout',
      plan: 'annual',
    })
  })
})
