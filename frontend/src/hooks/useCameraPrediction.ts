import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, predict } from '../api/client'
import type { PredictResponse, Sign } from '../api/types'
import { reliableSigns } from '../utils/cameraWarnings'
import { highestLevel, LEVEL_INFO } from '../utils/detection'

export const CAMERA_REQUEST_TIMEOUT_MS = 12_000
export const CAMERA_RESULT_TTL_MS = 3_000
export const CAMERA_FRAME_INTERVAL_MS = 250

type CameraStatus = 'idle' | 'starting' | 'running' | 'error'
export interface CameraResult {
  file: File
  prediction: PredictResponse
  latencyMs: number
  capturedAt: number
}

function cameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Chưa được phép dùng camera. Hãy cấp quyền camera trong trình duyệt rồi thử lại.'
    if (error.name === 'NotFoundError') return 'Không tìm thấy camera. Hãy kết nối camera rồi thử lại.'
    if (error.name === 'NotReadableError') return 'Không mở được camera. Camera có thể đang được ứng dụng khác sử dụng.'
  }
  return error instanceof Error ? error.message : 'Không thể mở camera. Hãy thử lại.'
}

export function useCameraPrediction(onSigns: (signs: readonly Sign[]) => void, onClear: () => void) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<CameraStatus>('idle')
  const [message, setMessage] = useState('Bấm Bật camera, sau đó đưa biển báo rõ nét vào khung hình.')
  const [result, setResult] = useState<CameraResult | null>(null)
  const [processing, setProcessing] = useState(false)
  const generation = useRef(0)
  const stream = useRef<MediaStream | null>(null)
  const active = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const controller = useRef<AbortController | null>(null)
  const callbacks = useRef({ onSigns, onClear })
  useEffect(() => { callbacks.current = { onSigns, onClear } }, [onSigns, onClear])

  const release = useCallback(() => {
    generation.current++
    active.current = false
    clearTimeout(timer.current)
    clearTimeout(expiry.current)
    clearTimeout(timeout.current)
    controller.current?.abort()
    controller.current = null
    for (const track of stream.current?.getTracks() ?? []) {
      track.onended = null
      track.stop()
    }
    stream.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    callbacks.current.onClear()
  }, [])

  const stop = useCallback((reason = 'Đã dừng camera.') => {
    release()
    setStatus('idle')
    setMessage(reason)
    setResult(null)
    setProcessing(false)
  }, [release])

  const fail = (text: string) => {
    release()
    setStatus('error')
    setMessage(text)
    setResult(null)
    setProcessing(false)
  }

  const start = async () => {
    if (active.current) return
    release()
    const token = generation.current
    active.current = true
    setStatus('starting')
    setResult(null)
    setMessage('Đang xin quyền và mở camera…')
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      fail('Trình duyệt này chưa cho phép dùng camera. Hãy mở trang bằng địa chỉ bảo mật (HTTPS) trên trình duyệt mới.')
      return
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (token !== generation.current) { media.getTracks().forEach((track) => track.stop()); return }
      stream.current = media
      const video = videoRef.current
      if (!video) { release(); return }
      video.srcObject = media
      media.getVideoTracks().forEach((track) => { track.onended = () => {
        if (token === generation.current) fail('Camera đã ngắt kết nối. Kết nối lại rồi bấm Bật camera.')
      } })
      await video.play()
      if (token !== generation.current) return
      setStatus('running')
      setMessage('Camera đang chạy. Giữ biển rõ nét, đủ sáng trong khung hình.')
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Trình duyệt không hỗ trợ chụp hình từ camera.')

      const capture = async () => {
        if (token !== generation.current) return
        if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
          timer.current = setTimeout(() => void capture(), CAMERA_FRAME_INTERVAL_MS)
          return
        }
        const request = new AbortController()
        controller.current = request
        const capturedAt = performance.now()
        setProcessing(true)
        timeout.current = setTimeout(() => {
          if (token === generation.current) fail('Nhận diện quá lâu nên camera đã dừng. Vui lòng thử bật lại sau.')
        }, CAMERA_REQUEST_TIMEOUT_MS)
        try {
          const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight))
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
          context.drawImage(video, 0, 0, canvas.width, canvas.height)
          const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
            (value) => value ? resolve(value) : reject(new Error('Không chụp được hình từ camera.')), 'image/jpeg', 0.9,
          ))
          if (token !== generation.current) return
          const file = new File([blob], 'webcam.jpg', { type: 'image/jpeg' })
          const prediction = await predict(file, request.signal)
          if (token !== generation.current) return
          const signs = reliableSigns(prediction.signs)
          const level = highestLevel(signs) ?? 0
          setResult({ file, capturedAt, latencyMs: Math.round(performance.now() - capturedAt), prediction: {
            ...prediction, signs, total_signs: signs.length, highest_level: level,
            highest_level_name: LEVEL_INFO[level].name, has_warning: level > 0,
          } })
          callbacks.current.onSigns(signs)
          clearTimeout(expiry.current)
          expiry.current = setTimeout(() => {
            if (token === generation.current) { setResult(null); callbacks.current.onClear() }
          }, CAMERA_RESULT_TTL_MS)
        } catch (error) {
          if (token !== generation.current) return
          fail(error instanceof ApiError ? `${error.message} Camera đã dừng; hãy thử bật lại.` : cameraError(error))
          return
        } finally {
          // A stale callback must never clear a NEW session's timer/controller.
          if (token === generation.current) {
            clearTimeout(timeout.current)
            controller.current = null
            setProcessing(false)
          }
        }
        if (token === generation.current) timer.current = setTimeout(() => void capture(), CAMERA_FRAME_INTERVAL_MS)
      }
      void capture()
    } catch (error) {
      if (token === generation.current) fail(cameraError(error))
    }
  }

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && active.current) stop('Đã dừng camera khi bạn chuyển sang tab khác. Bấm Bật camera để tiếp tục.')
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { document.removeEventListener('visibilitychange', onVisibility); release() }
  }, [release, stop])

  return { videoRef, status, message, result, processing, start, stop }
}
