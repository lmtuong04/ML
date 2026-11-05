import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiError, getHealth } from '../api/client'
import type { HealthResponse } from '../api/types'
import { HealthContext, type BackendStatus, type HealthState } from './context'

/** Chu kỳ tự gọi lại /health khi app đang mở */
export const POLL_MS = 10_000
/** Quá thời gian này mà /health chưa trả lời thì coi như mất kết nối */
export const TIMEOUT_MS = 5_000

interface Props {
  children: ReactNode
  pollMs?: number
}

export function HealthProvider({ children, pollMs = POLL_MS }: Props) {
  const [status, setStatus] = useState<BackendStatus>('checking')
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [detail, setDetail] = useState('đang chờ…')
  const [lastChecked, setLastChecked] = useState<Date | null>(null)
  const inflight = useRef<AbortController | null>(null)

  const check = useCallback(async () => {
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, TIMEOUT_MS)

    try {
      const data = await getHealth(controller.signal)
      setHealth(data)
      setStatus(data.model_loaded ? 'online' : 'loading')
      setDetail('200 OK')
    } catch (err) {
      // Bị huỷ vì có lần gọi mới hoặc component unmount -> bỏ qua kết quả cũ
      if (err instanceof DOMException && err.name === 'AbortError' && !timedOut) return
      setHealth(null)
      setStatus('offline')
      if (timedOut) setDetail('quá thời gian chờ')
      else if (err instanceof ApiError && err.status > 0) setDetail(`HTTP ${err.status}`)
      else setDetail('không phản hồi')
    } finally {
      clearTimeout(timer)
      if (inflight.current === controller) {
        inflight.current = null
        setLastChecked(new Date())
      }
    }
  }, [])

  // Đồng bộ với hệ thống bên ngoài (backend) bằng polling; check() chỉ setState sau await
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void check()
    const id = setInterval(() => void check(), pollMs)
    return () => {
      clearInterval(id)
      inflight.current?.abort()
    }
  }, [check, pollMs])

  const retry = useCallback(() => {
    setStatus('checking')
    setDetail('đang chờ…')
    void check()
  }, [check])

  const value = useMemo<HealthState>(
    () => ({ status, health, detail, lastChecked, retry }),
    [status, health, detail, lastChecked, retry],
  )

  return <HealthContext.Provider value={value}>{children}</HealthContext.Provider>
}
