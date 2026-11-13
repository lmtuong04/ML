import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, predict } from '../api/client'
import type { PredictResponse } from '../api/types'
import { validateImageFile } from '../utils/validateImage'

export const PREDICT_TIMEOUT_MS = 60_000

export type PredictionState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; result: PredictResponse }
  | { status: 'error'; message: string }

/** Mỗi request có danh tính riêng: phản hồi cũ không được ghi đè ảnh mới. */
export function usePrediction() {
  const [file, setFile] = useState<File | null>(null)
  const [state, setState] = useState<PredictionState>({ status: 'idle' })
  const active = useRef<{ controller: AbortController; timer: ReturnType<typeof setTimeout> } | null>(null)

  const cancel = useCallback(() => {
    const request = active.current
    active.current = null
    if (request) {
      clearTimeout(request.timer)
      request.controller.abort()
    }
  }, [])

  useEffect(() => cancel, [cancel])

  const selectFile = (next: File | null) => {
    cancel()
    setFile(next)
    setState({ status: 'idle' })
  }

  const run = async (ready: boolean) => {
    // Ref chặn cả hai lần bấm trong cùng một lượt render.
    if (!ready || !file || active.current) return
    const validation = validateImageFile(file)
    if (!validation.ok) {
      setState({ status: 'error', message: validation.error })
      return
    }

    const controller = new AbortController()
    const request = {
      controller,
      timer: setTimeout(() => {
        if (active.current !== request) return
        cancel()
        setState({ status: 'error', message: 'Nhận diện quá thời gian chờ (60 giây). Vui lòng thử lại.' })
      }, PREDICT_TIMEOUT_MS),
    }
    active.current = request
    setState({ status: 'loading' })

    try {
      const result = await predict(file, controller.signal, { augment: true })
      if (active.current !== request) return
      setState({ status: 'success', result })
    } catch (error) {
      if (active.current !== request) return
      setState({
        status: 'error',
        message: error instanceof ApiError
          ? error.message
          : 'Không thể đọc kết quả nhận diện. Vui lòng thử lại.',
      })
    } finally {
      clearTimeout(request.timer)
      if (active.current === request) active.current = null
    }
  }

  return { file, state, selectFile, run }
}
