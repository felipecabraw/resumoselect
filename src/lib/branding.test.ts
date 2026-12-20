import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('development credit', () => {
  it('uses the canonical @servidor_ia_br handle on every public surface', async () => {
    const pixSupport = await readFile(resolve(process.cwd(), 'src/lib/pixSupport.ts'), 'utf8')
    expect(pixSupport).toContain("AUTHOR_HANDLE = '@servidor_ia_br'")

    const sources = await Promise.all([
      'src/App.tsx',
      'src/components/Sidebar.tsx',
      'src/landing/LandingPage.tsx',
    ].map((path) => readFile(resolve(process.cwd(), path), 'utf8')))

    for (const source of sources) {
      expect(source).not.toContain('@projetoddp')
      expect(source).not.toMatch(/Desenvolvido por\s+(?:<[^>]+>)?@felipecabraw/i)
      expect(source.includes('@servidor_ia_br') || source.includes('AUTHOR_HANDLE')).toBe(true)
    }
  })
})
