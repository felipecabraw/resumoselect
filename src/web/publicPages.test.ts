import { describe, expect, it } from 'vitest'
import { renderLegalMarkdown } from '../../scripts/publicPages'

describe('public legal content', () => {
  it('renders readable headings, lists and emphasis while escaping embedded HTML', () => {
    const html = renderLegalMarkdown('# Termos\n\nTexto **importante**.\n\n- Primeiro\n  continua\n- Segundo\n\n<script>alert(1)</script>')
    expect(html).toContain('<h1>Termos</h1>')
    expect(html).toContain('<strong>importante</strong>')
    expect(html).toContain('<li>Primeiro continua</li>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })
})
