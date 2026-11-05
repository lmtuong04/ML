import { createContext, useContext } from 'react'
import type { HealthResponse } from '../api/types'

/**
 * checking: đang gọi /health lần đầu (hoặc người dùng bấm "Kiểm tra lại")
 * online:   server trả 200 và model_loaded = true
 * loading:  server trả 200 nhưng model chưa nạp xong (model_loaded = false)
 * offline:  không gọi được /health (backend tắt, proxy trả 5xx, timeout...)
 */
export type BackendStatus = 'checking' | 'online' | 'loading' | 'offline'

export interface HealthState {
  status: BackendStatus
  health: HealthResponse | null
  /** Mô tả ngắn kết quả lần gọi gần nhất, ví dụ "200 OK" hoặc "không phản hồi" */
  detail: string
  lastChecked: Date | null
  /** Gọi lại /health ngay lập tức */
  retry: () => void
}

export const HealthContext = createContext<HealthState | null>(null)

export function useHealth(): HealthState {
  const ctx = useContext(HealthContext)
  if (!ctx) throw new Error('useHealth() phải được dùng bên trong <HealthProvider>')
  return ctx
}
