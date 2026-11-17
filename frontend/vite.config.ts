import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Backend FastAPI chạy ở cổng 8000 và KHÔNG có tiền tố /api.
// Trình duyệt gọi /api/health -> Vite chuyển tiếp thành http://localhost:8000/health
const BACKEND_URL = process.env.VITE_BACKEND_URL ?? 'http://localhost:8000'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: BACKEND_URL,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    // T11: test tương phản đọc nội dung thật của index.css (?raw); các file CSS khác vẫn bỏ qua như cũ
    css: { include: [/index\.css/] },
  },
})
