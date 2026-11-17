import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, getHealth, predict } from './client'
import type { PredictResponse } from './types'

const sample: PredictResponse = {
  filename: 'anh.jpg',
  inference_time_ms: 120.5,
  total_signs: 1,
  has_warning: true,
  highest_level: 2,
  highest_level_name: 'Nguy hiểm',
  signs: [
    {
      sign_id: 1,
      code: 'P.131a',
      name: 'Cấm đỗ xe',
      warning: 'Cấm đỗ xe',
      level: 2,
      level_name: 'Nguy hiểm',
      confidence: 0.9984,
      det_confidence: 0.8035,
      bbox: [710, 380, 806, 483],
      top5: [{ code: 'P.131a', name: 'Cấm đỗ xe', confidence: 0.9984 }],
    },
  ],
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const mockFetch = (impl: typeof fetch) => {
  const fn = vi.fn<typeof fetch>(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

const image = () => new File(['x'], 'anh.jpg', { type: 'image/jpeg' })

afterEach(() => vi.unstubAllGlobals())

describe('predict()', () => {
  it('thành công: gửi multipart POST /api/predict và trả đúng dữ liệu', async () => {
    const fetchMock = mockFetch(async () => json(sample))
    const file = image()

    const result = await predict(file)

    expect(result).toEqual(sample)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/predict')
    if (!init) throw new Error('Thiếu cấu hình request')
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(FormData)
    expect((init.body as FormData).get('file')).toBe(file)
    expect(init.headers).toBeUndefined() // để trình duyệt tự đặt Content-Type + boundary
  })

  it('augment: thêm ?augment=true vào URL', async () => {
    const fetchMock = mockFetch(async () => json(sample))

    await predict(image(), undefined, { augment: true })

    expect(fetchMock.mock.calls[0][0]).toBe('/api/predict?augment=true')
  })

  it('lỗi 400: ném ApiError mang status và thông báo từ backend', async () => {
    mockFetch(async () => json({ detail: 'File phải là ảnh (jpg, png, ...)' }, 400))

    const err = await predict(new File(['x'], 'a.txt', { type: 'text/plain' })).catch((e) => e)

    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(400)
    expect(err.message).toBe('File phải là ảnh (jpg, png, ...)')
  })

  it('lỗi 422: gộp các thông báo trong detail dạng mảng', async () => {
    mockFetch(async () => json({ detail: [{ msg: 'Field required' }, { msg: 'Sai kiểu' }] }, 422))

    await expect(predict(image())).rejects.toMatchObject({ status: 422, message: 'Field required; Sai kiểu' })
  })

  it('lỗi 500 không phải JSON: dùng thông báo mặc định', async () => {
    mockFetch(async () => new Response('Internal Server Error', { status: 500 }))

    await expect(predict(image())).rejects.toMatchObject({ status: 500, message: 'Máy chủ đang gặp sự cố (mã lỗi 500). Vui lòng thử lại sau.' })
  })

  it('mất kết nối: ném ApiError status 0', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })

    await expect(predict(image())).rejects.toMatchObject({ name: 'ApiError', status: 0 })
  })
})

describe('getHealth()', () => {
  it('gọi GET /api/health và trả JSON', async () => {
    const health = { status: 'ok', model_loaded: true, detector: 'd.pt', classifier: 'c.pt' }
    const fetchMock = mockFetch(async () => json(health))

    await expect(getHealth()).resolves.toEqual(health)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/health', { signal: undefined })
  })
})
