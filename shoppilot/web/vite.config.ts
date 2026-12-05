import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: { __SP_VERSION__: JSON.stringify('check-v5c'), __SP_DIR__: JSON.stringify(process.cwd()) },
  // fixed port: the saved login lives per address, so a different port would look like logged out
  server: { port: 5173, strictPort: true },
})
