import sharp from 'sharp'
import { join } from 'node:path'

for (const name of ['resumoselect-constitucional', 'resumoselect-direito-civil', 'resumoselect-penal']) {
  await sharp(join('public/landing', `${name}.png`)).webp({ quality: 88 }).toFile(join('public/landing', `${name}.webp`))
}
await sharp('public/landing/resumoselect-editor-no-pix.webp').resize(1200, 630, { fit: 'contain', background: '#f3f7f5' }).jpeg({ quality: 85, mozjpeg: true }).toFile('public/landing/resumoselect-og.jpg')
