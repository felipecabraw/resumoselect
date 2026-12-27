import sharp from 'sharp'
import { join } from 'node:path'
import { generateOgImage } from './generate-og-image.mjs'

for (const name of ['resumoselect-constitucional', 'resumoselect-direito-civil', 'resumoselect-penal']) {
  await sharp(join('public/landing', `${name}.png`)).webp({ quality: 88 }).toFile(join('public/landing', `${name}.webp`))
}
await generateOgImage()
