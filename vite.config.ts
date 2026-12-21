import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publicPages } from './scripts/publicPages.ts'

const proEntryPath = resolve(process.cwd(), 'pro/web/index.ts')
const useProEdition = process.env.RESUMOSELECT_EDITION === 'pro' && existsSync(proEntryPath)
const extensionsProviderPath = useProEdition
  ? proEntryPath
  : resolve(process.cwd(), 'src/extensions/ossRegistry.ts')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), publicPages()],
  resolve: {
    alias: {
      '@resumoselect/extensions-provider': extensionsProviderPath,
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? 'desenvolvimento'),
    __APP_EDITION__: JSON.stringify(useProEdition ? 'pro' : 'oss'),
  },
  build: {
    minify: true,
    sourcemap: false,
  },
  clearScreen: false,
  server: {
    strictPort: true,
    port: 1420,
  },
})
