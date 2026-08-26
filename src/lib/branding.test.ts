import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('development credit', () => {
  it('uses the canonical Felipe Cabral handle on every public surface', async () => {
    const sources = await Promise.all([
      'src/App.tsx',
      'src/components/Sidebar.tsx',
      'src/landing/LandingPage.tsx',
    ].map((path) => readFile(resolve(process.cwd(), path), 'utf8')))

    for (const source of sources) {
      expect(source).not.toContain('@projetoddp')
      expect(source).toContain('@felipecabraw')
    }
  })
})
