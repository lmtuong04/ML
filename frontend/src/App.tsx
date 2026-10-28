import { useEffect, useState } from 'react'
import { getHealth } from './api/client'
import type { HealthResponse } from './api/types'

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then(setHealth)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : String(err))
      })
    return () => controller.abort()
  }, [])

  return (
    <main>
      <h1>Hệ thống nhận diện biển báo giao thông</h1>
      <h2>Trạng thái backend</h2>
      {error && <p role="alert">{error}</p>}
      {!error && !health && <p>Đang kiểm tra backend...</p>}
      {health && <pre>{JSON.stringify(health, null, 2)}</pre>}
    </main>
  )
}
