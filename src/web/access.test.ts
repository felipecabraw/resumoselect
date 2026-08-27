import { describe, expect, it } from 'vitest'

import { isLifetimeAccessState } from './access'

describe('web account access states', () => {
  it('recognizes founder and owner access as lifetime licenses', () => {
    expect(isLifetimeAccessState('founder')).toBe(true)
    expect(isLifetimeAccessState('owner')).toBe(true)
  })

  it('does not treat temporary access as a lifetime license', () => {
    expect(isLifetimeAccessState('active')).toBe(false)
    expect(isLifetimeAccessState('trialing')).toBe(false)
    expect(isLifetimeAccessState(null)).toBe(false)
  })
})
