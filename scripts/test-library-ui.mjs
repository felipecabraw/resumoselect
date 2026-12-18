import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { expect } from 'playwright/test'
import { zipSync, strToU8 } from 'fflate'
import sharp from 'sharp'

// Run with a synthetic access controller and synthetic files; never logs into a real account.
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '1421', '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
let serverOutput = ''
server.stdout.on('data', (chunk) => { serverOutput += chunk })
server.stderr.on('data', (chunk) => { serverOutput += chunk })
let browser
let page
const errors = []
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch('http://127.0.0.1:1421')).ok) break } catch { /* Startup. */ }
    if (server.exitCode !== null || attempt > 60) throw Error(`Vite did not start: ${serverOutput}`)
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await page.route('**/src/lib/commercialAccess.ts*', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    const capabilities = Object.fromEntries(['read','export','backup','diagnostics','create','edit','delete','capture','ocr','import','restore'].map(key => [key, true]));
    export const INITIAL_COMMERCIAL_ACCESS = {state:'owner',userId:null,capabilities,offline:false,errorCode:null};
    export class CommercialAccessError extends Error {}
    export function createCommercialAccessController() { return { initialize:async()=>INITIAL_COMMERCIAL_ACCESS, refresh:async()=>INITIAL_COMMERCIAL_ACCESS, getSession:async()=>null }; }
  ` }))
  const documents = ['one', 'two'].map((id) => ({ id, title: `Aula ${id}`, createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z', blocks: [] }))
  await page.addInitScript(({ documents }) => {
    localStorage.setItem('resumoselect.documents', JSON.stringify(documents))
  }, { documents })
  await page.goto('http://127.0.0.1:1421/?app=1', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Biblioteca', exact: true })).toBeVisible({ timeout: 60000 })
  await page.getByRole('button', { name: 'Criar pasta de matéria', exact: true }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Português')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Selecionar', exact: true }).click()
  await page.getByLabel('Selecionar Aula one', { exact: true }).check()
  await page.getByLabel('Selecionar Aula two', { exact: true }).check()
  await page.getByRole('button', { name: 'Mover…', exact: true }).click()
  await page.getByLabel('Pasta de destino').selectOption({ label: 'Português' })
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('resumoselect.documents') ?? '[]'))
  if (stored.length !== 2 || !stored.every((document) => document.folderId)) throw Error('Batch move did not persist')
  await page.getByRole('button', { name: 'Abrir…', exact: true }).click()
  const portable = { format: 'resumoselect.document', schemaVersion: 1, document: { ...documents[0], title: 'Continuidade em outro computador' }, folder: { id: 'remote-folder', name: 'Direito' } }
  await page.locator('input[type=file]').setInputFiles({ name: 'Resumo.resumoselect', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(portable)) })
  await expect(page.getByRole('heading', { name: 'Continuidade em outro computador' })).toBeVisible()
  await page.getByRole('button', { name: 'Importar cópia editável' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.locator('.document-select strong', { hasText: 'Continuidade em outro computador' })).toBeVisible()
  const jpeg = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#0f8a7b' } }).jpeg().toBuffer()
  const docx = zipSync({
    'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>Texto importado com imagem</w:t></w:r><a:blip r:embed="img1"/></w:p></w:body></w:document>'),
    'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="img1" Target="media/photo.jpg"/></Relationships>'),
    'word/media/photo.jpg': jpeg,
  })
  await page.getByRole('button', { name: 'Abrir…', exact: true }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'Aula com imagem.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(docx) })
  await expect(page.getByRole('heading', { name: 'Aula com imagem', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Importar cópia editável' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  const images = await page.evaluate(() => JSON.parse(localStorage.getItem('resumoselect.documents') ?? '[]').flatMap((document) => document.blocks).filter((block) => block.kind === 'image'))
  if (images.length !== 1 || !images[0].src.startsWith('data:image/png;base64,') || images[0].width !== 16) throw Error('DOCX JPEG was not converted to native PNG')
  await page.getByRole('button', { name: 'Arquivo', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Salvar no Google Drive…', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Salvar uma cópia no Google Drive' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Conectar e escolher pasta…' })).toBeDisabled()
  await page.getByRole('button', { name: 'Fechar', exact: true }).last().click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await mkdir('output', { recursive: true })
  await page.screenshot({ path: 'output/library-smoke.png', fullPage: true })
  if (errors.length) throw Error(`Browser errors: ${errors.join('; ')}`)
  console.log('Library UI verified: folders, batch move, portable import, native dialogs and Drive fallback.')
} catch (error) {
  console.error('Page errors:', errors, 'Body:', await page?.locator('body').innerText())
  throw error
} finally {
  await browser?.close()
  server.kill()
}
