import { describe, expect, it } from 'vitest'

import { parseWebRoute } from './routes'

describe('web portal routes', () => {
  it('parses the landing page and account routes', () => {
    expect(parseWebRoute('')).toEqual({ name: 'home', plan: null })
    expect(parseWebRoute('#/conta')).toEqual({ name: 'account', plan: null })
    expect(parseWebRoute('#/entrar?next=assinar&plan=annual')).toEqual({
      name: 'auth',
      plan: 'annual',
    })
  })

  it('only accepts known plans and routes', () => {
    expect(parseWebRoute('#/assinar?plan=monthly')).toEqual({ name: 'checkout', plan: 'monthly' })
    expect(parseWebRoute('#/assinar?plan=invalid')).toEqual({ name: 'checkout', plan: null })
    expect(parseWebRoute('#/unknown')).toEqual({ name: 'home', plan: null })
  })
})
