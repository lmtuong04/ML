import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'

// Backend FastAPI chạy ở cổng 8000 và KHÔNG có tiền tố /api.
// Dev và preview dùng chung proxy; static hosting cần reverse proxy riêng.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const proxy = {
    '/api': {
      target: env.VITE_BACKEND_URL || 'http://127.0.0.1:8000',
      changeOrigin: true,
      rewrite: (path: string) => path.replace(/^\/api/, ''),
    },
  }
  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy,
    },
    preview: { port: 4173, strictPort: true, proxy },
    test: {
      environment: 'jsdom',
      // T11: kiểm tra tương phản bằng CSS thật.
      css: { include: [/index\.css/] },
    },
  }
})
