import { describe, expect, it } from 'vitest'
import { createCookieConfig } from './cookieConfig'

describe('cookie consent framework configuration', () => {
  it('uses a full-width bar with discreet cookie language and equal choices', () => {
    const config = createCookieConfig()
    const translation = config.language.translations['pt-BR']
    expect(config.mode).toBe('opt-in')
    expect(config.guiOptions?.consentModal).toMatchObject({ layout: 'bar inline', position: 'bottom', equalWeightButtons: true })
    expect(typeof translation).toBe('object')
    if (typeof translation !== 'object') throw new Error('Expected inline Portuguese translation')
    expect(translation.consentModal.title).toBe('Cookies no ResumoSelect')
    expect(translation.consentModal.description).not.toMatch(/analytics/iu)
    expect(translation.consentModal.acceptAllBtn).toBe('Aceitar opcionais')
    expect(translation.consentModal.acceptNecessaryBtn).toBe('Somente necessários')
    expect(config.categories.analytics.autoClear?.cookies[0].name).toEqual(/^_ga/)
  })
})
