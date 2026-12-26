import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

describe('signed updater configuration', () => {
  it('accepts only the configured HTTPS release feed and signed artifacts', async () => {
    const raw = await readFile(
      resolve(process.cwd(), 'src-tauri/tauri.conf.json'),
      'utf8',
    )
    const config = JSON.parse(raw) as {
      plugins?: {
        updater?: {
          pubkey?: string
          endpoints?: string[]
          windows?: { installMode?: string }
        }
      }
      bundle?: { createUpdaterArtifacts?: boolean }
    }
    const updater = config.plugins?.updater
    expect(updater?.endpoints).toEqual([
      'https://github.com/felipecabraw/resumoselect-releases/releases/latest/download/latest.json',
    ])
    expect(updater?.pubkey).toMatch(/^[A-Za-z0-9+/=]+$/u)
    expect(
      Buffer.from(updater?.pubkey ?? '', 'base64').toString('utf8'),
    ).toContain('minisign public key')
    expect(updater?.windows?.installMode).toBe('passive')
    expect(config.bundle?.createUpdaterArtifacts).toBe(true)
  })

  it('keeps release creation in draft with updater signatures attached', async () => {
    const workflow = await readFile(
      resolve(process.cwd(), '.github/workflows/release.yml'),
      'utf8',
    )
    expect(workflow).toContain('releaseDraft: true')
    expect(workflow).toContain('uploadUpdaterJson: true')
    expect(workflow).toContain('uploadUpdaterSignatures: true')
    expect(workflow).toContain('TAURI_SIGNING_PRIVATE_KEY')
    expect(workflow).toContain('GITHUB_TOKEN: ${{ secrets.RELEASES_TOKEN }}')
    expect(workflow).toContain('owner: felipecabraw')
    expect(workflow).toContain('repo: resumoselect-releases')
    expect(workflow).toContain('releaseCommitish: main')
  })

  it('keeps private preview installers out of the updater channel', async () => {
    const raw = await readFile(
      resolve(process.cwd(), 'src-tauri/tauri.preview.conf.json'),
      'utf8',
    )
    const config = JSON.parse(raw) as {
      bundle?: { createUpdaterArtifacts?: boolean }
    }
    expect(config.bundle?.createUpdaterArtifacts).toBe(false)

    const workflow = await readFile(
      resolve(process.cwd(), '.github/workflows/beta-installer.yml'),
      'utf8',
    )
    expect(workflow).toContain('npm run tauri:build:preview')
    expect(workflow).toContain('actions/upload-artifact@')
    expect(workflow).not.toContain('releaseDraft:')
    expect(workflow).not.toContain('TAURI_SIGNING_PRIVATE_KEY')
  })

  it('builds the NSIS installer exclusively in Brazilian Portuguese', async () => {
    const raw = await readFile(
      resolve(process.cwd(), 'src-tauri/tauri.conf.json'),
      'utf8',
    )
    const config = JSON.parse(raw) as {
      bundle?: {
        windows?: {
          nsis?: {
            languages?: string[]
            displayLanguageSelector?: boolean
          }
        }
      }
    }
    const nsis = config.bundle?.windows?.nsis

    expect(nsis?.languages).toEqual(['PortugueseBR'])
    expect(nsis?.displayLanguageSelector).toBe(false)
  })

  it('requires explicit user confirmation before installing a startup update', async () => {
    const appSource = await readFile(resolve(process.cwd(), 'src/App.tsx'), 'utf8')
    const hookSource = await readFile(resolve(process.cwd(), 'src/hooks/useAppUpdater.ts'), 'utf8')
    const combined = `${appSource}\n${hookSource}`

    expect(combined).toContain("setUpdateStatus('available')")
    expect(combined).toContain('Atualização disponível')
    expect(combined).not.toContain('await installUpdate(update, true)')
  })
})
