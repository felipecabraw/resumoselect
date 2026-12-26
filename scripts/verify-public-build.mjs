import { readFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const titles = new Set()
const hosting = JSON.parse(readFileSync('vercel.json', 'utf8'))
assert.equal(hosting.cleanUrls, true)
assert.deepEqual(hosting.rewrites, [
  { source: '/auth/callback', destination: '/' },
  { source: '/metricas', destination: '/' },
  { source: '/admin', destination: '/' },
])
for (const file of ['index.html', 'privacidade.html', 'termos.html', 'obrigado.html', '404.html']) {
  const html = readFileSync(`dist/${file}`, 'utf8')
  const title = html.match(/<title>(.*?)<\/title>/)?.[1]
  assert.ok(title, `Missing title: ${file}`)
  assert.ok(!titles.has(title), `Repeated title: ${file}`)
  titles.add(title)
  assert.match(html, /name="description"\s+content="[^"]+"/)
  assert.match(html, /rel="canonical" href="https:\/\/resumoselect.vercel.app/)
  const image = html.match(/property="og:image" content="([^"]+)"/)?.[1]
  assert.ok(image && existsSync(`dist${new URL(image).pathname}`), `Broken OG: ${file}`)
  assert.match(html, /app-icon\.png/)
  if (file !== 'index.html') {
    assert.match(html, /<h1>/)
    assert.match(html, /<script[^>]+type="module"/)
    assert.match(html, /data-public-page/)
  }
}
assert.match(readFileSync('dist/robots.txt', 'utf8'), /Sitemap: https:\/\/resumoselect.vercel.app\/sitemap.xml/)
assert.equal((readFileSync('dist/sitemap.xml', 'utf8').match(/<loc>/g) ?? []).length, 4)
assert.match(readFileSync('dist/404.html', 'utf8'), /noindex, follow/)
assert.match(readFileSync('dist/termos.html', 'utf8'), /Licença MIT/)
assert.match(readFileSync('dist/termos.html', 'utf8'), /@servidor_ia_br/)
assert.doesNotMatch(readFileSync('dist/termos.html', 'utf8'), /Mercado Pago/i)
assert.match(readFileSync('dist/privacidade.html', 'utf8'), /SQLite/)
assert.match(readFileSync('dist/privacidade.html', 'utf8'), /Supabase/)
assert.doesNotMatch(readFileSync('dist/privacidade.html', 'utf8'), /Mercado Pago/i)
assert.ok(existsSync('dist/pix-qrcode.png'), 'Missing dist/pix-qrcode.png')
for (const name of ['constitucional', 'direito-civil', 'penal']) assert.ok(existsSync(`dist/landing/resumoselect-${name}.webp`))
console.log('Public build verified: five HTML pages, unique titles, canonical URLs, social image, robots, sitemap and WebP assets.')
