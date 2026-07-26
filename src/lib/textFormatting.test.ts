import { describe, expect, it } from 'vitest'

import { buildFormattedHtml, getTextAppearance } from './textFormatting'

describe('text formatting', () => {
  it('preserves the current emphasis when changing only the color', () => {
    const html = buildFormattedHtml('Texto <importante>', '<p style="font-weight: 700; font-style: italic">Texto</p>', { color: '#2459B3' })
    expect(html).toContain('color: #2459B3')
    expect(html).toContain('font-weight: 700')
    expect(html).toContain('font-style: italic')
    expect(html).toContain('Texto &lt;importante&gt;')
  })

  it('removes an explicit color while keeping the remaining formatting', () => {
    const html = buildFormattedHtml('Texto', '<p style="color: #A13029; font-weight: 700">Texto</p>', { color: '' })
    expect(html).not.toContain('color:')
    expect(getTextAppearance(html)).toEqual({ fontWeight: 700 })
  })

  it('forces a newly captured topic to bold while preserving its other appearance', () => {
    const html = buildFormattedHtml(
      'Princípios constitucionais',
      '<p style="color: #2459B3; font-style: italic">Princípios constitucionais</p>',
      { bold: true },
    )

    expect(getTextAppearance(html)).toEqual({
      color: '#2459B3',
      fontWeight: 700,
      fontStyle: 'italic',
    })
  })
})
