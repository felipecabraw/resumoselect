import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publicPages } from './scripts/publicPages.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), publicPages()],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? 'desenvolvimento'),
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
