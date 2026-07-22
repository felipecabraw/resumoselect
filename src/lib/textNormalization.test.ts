import { describe, expect, it } from 'vitest'

import { normalizeTextFlow } from './textNormalization'

describe('normalizeTextFlow', () => {
  it('joins artificial wrapping while preserving real paragraphs', () => {
    expect(normalizeTextFlow('A norma ainda cabe\nna mesma linha conceitual.\n\nNovo parágrafo.')).toBe(
      'A norma ainda cabe na mesma linha conceitual.\n\nNovo parágrafo.',
    )
  })

  it('preserves explicit list items and removes line-end hyphenation', () => {
    expect(normalizeTextFlow('Texto jurí-\ndico\n- primeiro item\n- segundo item')).toBe(
      'Texto jurídico\n- primeiro item\n- segundo item',
    )
  })

  it('normalizes tabs, non-breaking spaces and Windows line endings', () => {
    expect(normalizeTextFlow('  Um\ttexto\r\ncom\u00a0espaços  ')).toBe('Um texto com espaços')
  })
})
