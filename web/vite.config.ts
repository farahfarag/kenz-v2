import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: { __SP_VERSION__: JSON.stringify('full-v11'), __SP_DIR__: JSON.stringify(process.cwd()) },
  // fixed port: the saved login lives per address, so a different port would look like logged out
  server: { port: 5173, strictPort: true },
  // KENZ-INVOICE: the printable invoice is its own small page, so opening it costs nothing of the app
  build: { rollupOptions: { input: { main: resolve(__dirname, 'index.html'), invoice: resolve(__dirname, 'invoice.html') } } },
})
