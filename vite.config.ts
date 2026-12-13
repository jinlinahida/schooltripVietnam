import { defineConfig } from 'vite'
export default defineConfig({
  build: { assetsInlineLimit: 0 },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})
