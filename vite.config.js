import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: {
    'process.env': {},
    'process.browser': true,
    'process.version': '"v18.0.0"',
    'global': 'globalThis',
  },
  optimizeDeps: {
    include: ['recharts', 'ketcher-standalone', 'openchemlib']
  },
  worker: { format: 'es' },
  // Sin source maps en la versión compilada (ocupan mucho y solo sirven para depurar)
  build: { sourcemap: false },
  // Modo local (Ronda 7): /api va al servidor de Node (npm run server, puerto 3001)
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false },
    },
  },
})