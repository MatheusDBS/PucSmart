import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Dev: http://localhost:5173 com proxy de /api para o FastAPI (8000).
// Build: gera em ../public, servido pelo FastAPI (um único deploy no Cloud Run).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8000' },
  },
  build: {
    outDir: '../public',
    emptyOutDir: true,
    rollupOptions: { output: { manualChunks: { charts: ['recharts'] } } },
  },
})
