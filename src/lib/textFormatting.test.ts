// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'

import {
  buildFormattedHtml,
  getTextAppearance,
  plainTextToRichHtml,
  richTextToPlainText,
  sanitizeRichTextHtml,
} from './textFormatting'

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

  it('removes emphasis when the editor toggles it off', () => {
    const html = buildFormattedHtml(
      'Texto',
      '<p style="font-weight: 700; font-style: italic">Texto</p>',
      { bold: false, italic: false },
    )

    expect(html).not.toContain('font-weight:')
    expect(html).not.toContain('font-style:')
    expect(getTextAppearance(html)).toEqual({})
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

  it('preserves a selected-text highlight independently from the text color', () => {
    const html = buildFormattedHtml('Trecho importante', '<p style="color: #2459B3">Trecho importante</p>', { highlight: '#FFF2A8' })

    expect(html).toContain('color: #2459B3')
    expect(html).toContain('background-color: #FFF2A8')
    expect(getTextAppearance(html)).toMatchObject({ color: '#2459B3', backgroundColor: '#FFF2A8' })
  })

  it('sanitizes rich text while retaining supported inline styles', () => {
    const html = sanitizeRichTextHtml('<p onclick="alert(1)">Texto <span style="color: rgb(36, 89, 179); background-color: rgb(255, 242, 168); position: fixed">marcado</span><script>alert(1)</script></p>')

    expect(html).not.toContain('onclick')
    expect(html).not.toContain('script')
    expect(html).not.toContain('position')
    expect(html).toContain('color: rgb(36, 89, 179)')
    expect(html).toContain('background-color: rgb(255, 242, 168)')
  })

  it('keeps line breaks synchronized between rich html and plain content', () => {
    const html = plainTextToRichHtml('Primeira linha\nSegunda linha')

    expect(richTextToPlainText(html)).toBe('Primeira linha\nSegunda linha')
  })
})
