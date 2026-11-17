import type { HealthResponse, PredictResponse } from './types'

/** Mặc định gọi qua proxy của Vite (/api -> backend). Có thể đổi bằng biến môi trường VITE_API_BASE. */
export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api'

/** Lỗi từ API. status = 0 nghĩa là không kết nối được backend (mất mạng, server chưa chạy). */
export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** FastAPI trả lỗi dạng {"detail": "..."} (400) hoặc {"detail": [{"msg": "..."}]} (422). */
async function readErrorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json()
    const detail = body?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map((d) => d?.msg ?? String(d)).join('; ')
  } catch {
    // body không phải JSON -> dùng thông báo mặc định bên dưới
  }
  return `Máy chủ đang gặp sự cố (mã lỗi ${res.status}). Vui lòng thử lại sau.`
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, init)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err // người dùng huỷ, không phải lỗi
    throw new ApiError(0, 'Không kết nối được máy chủ. Vui lòng kiểm tra kết nối mạng rồi thử lại.')
  }
  if (!res.ok) throw new ApiError(res.status, await readErrorMessage(res))
  return (await res.json()) as T
}

/** GET /health */
export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>('/health', { signal })
}

/**
 * POST /predict: gửi 1 ảnh, nhận danh sách biển báo.
 * augment = true bật TTA ở backend: bắt được biển khó hơn nhưng chậm hơn ~2-3 lần,
 * nên chỉ dùng cho ảnh tải lên, không dùng cho webcam.
 */
export function predict(
  file: File,
  signal?: AbortSignal,
  options: { augment?: boolean } = {},
): Promise<PredictResponse> {
  const body = new FormData()
  body.append('file', file) // tên field phải là "file" để khớp tham số của backend
  // KHÔNG tự đặt header Content-Type: trình duyệt sẽ tự thêm multipart boundary.
  const path = options.augment ? '/predict?augment=true' : '/predict'
  return request<PredictResponse>(path, { method: 'POST', body, signal })
}

/** GET /tts: đọc câu tiếng Việt bằng giọng offline của server, trả về file WAV. */
export async function getSpeech(text: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}/tts?text=${encodeURIComponent(text)}`, { signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'Không kết nối được máy chủ. Vui lòng kiểm tra kết nối mạng rồi thử lại.')
  }
  if (!res.ok) throw new ApiError(res.status, await readErrorMessage(res))
  return res.arrayBuffer()
}
