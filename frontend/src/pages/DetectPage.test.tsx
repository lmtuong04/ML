import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HealthContext, type BackendStatus, type HealthState } from '../health/context'
import { PREDICT_TIMEOUT_MS } from '../hooks/usePrediction'
import DetectPage from './DetectPage'

const emptyResult = {
  filename: 'a.png', inference_time_ms: 123, total_signs: 0,
  has_warning: false, highest_level: 0, highest_level_name: 'Thông tin', signs: [],
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
const health = (status: BackendStatus): HealthState => ({
  status, health: null, detail: '', lastChecked: null, retry: vi.fn(),
})
const page = (status: BackendStatus = 'online') => (
  <HealthContext.Provider value={health(status)}><DetectPage /></HealthContext.Provider>
)
const pick = (name = 'a.png', type = 'image/png') => {
  const file = new File(['image'], name, { type })
  fireEvent.change(screen.getByLabelText('Chọn ảnh biển báo'), { target: { files: [file] } })
  return file
}
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Nhận diện' }))
const state = () => screen.getByRole('heading', { name: 'Kết quả' }).parentElement!.getAttribute('data-state')

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => json(emptyResult)))
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('T6: gọi nhận diện và trạng thái', () => {
  it('idle: chưa chọn ảnh không gửi được; chọn ảnh không tự gọi API', () => {
    render(page())
    expect(state()).toBe('idle')
    expect((screen.getByRole('button', { name: 'Nhận diện' }) as HTMLButtonElement).disabled).toBe(true)
    pick()
    expect(state()).toBe('idle')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('idle → loading → success; gửi đúng multipart và chặn gửi trùng', async () => {
    let resolve!: (value: Response) => void
    const mock = vi.fn<typeof fetch>(() => new Promise((r) => { resolve = r }))
    vi.stubGlobal('fetch', mock)
    render(page())
    const file = pick()
    submit()
    expect(state()).toBe('loading')
    const button = screen.getByRole('button', { name: 'Đang nhận diện…' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(mock).toHaveBeenCalledTimes(1)
    const [url, options] = mock.mock.calls[0]
    if (!options) throw new Error('Thiếu cấu hình request')
    expect(url).toBe('/api/predict?augment=true')
    expect(options?.method).toBe('POST')
    expect((options.body as FormData).get('file')).toBe(file)
    expect(options?.headers).toBeUndefined()
    await act(async () => resolve(json({ ...emptyResult, total_signs: 1, signs: [{
      sign_id: 1, code: 'P.131a', name: 'Cấm đỗ xe', warning: 'Không đỗ xe',
      confidence: .98, level: 2, level_name: 'Nguy hiểm',
    }] })))
    expect(state()).toBe('success')
    const table = within(screen.getByRole('table'))
    expect(table.getByText('P.131a')).toBeTruthy()
    expect(table.getByText('Cấm đỗ xe')).toBeTruthy()
    expect(table.getByText('98.0%')).toBeTruthy()
  })

  it('không có biển báo vẫn là success; đổi/bỏ ảnh reset về idle', async () => {
    render(page())
    pick()
    submit()
    await screen.findByText('Không phát hiện biển báo trong ảnh.')
    expect(state()).toBe('success')
    pick('b.png')
    expect(state()).toBe('idle')
    expect(screen.queryByText('Không phát hiện biển báo trong ảnh.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ảnh' }))
    expect(state()).toBe('idle')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it.each([400, 422, 500])('HTTP %s → error; giữ ảnh và thử lại thành công', async (status) => {
    const mock = vi.fn<typeof fetch>(async () => json({ detail: 'Không xử lý được ảnh' }, status))
    vi.stubGlobal('fetch', mock)
    render(page())
    pick()
    submit()
    expect((await screen.findByRole('alert')).textContent).toBe('Không xử lý được ảnh')
    expect(state()).toBe('error')
    expect(screen.getByRole('img')).toBeTruthy()
    mock.mockImplementation(async () => json(emptyResult))
    fireEvent.click(screen.getByRole('button', { name: 'Thử nhận diện lại' }))
    await waitFor(() => expect(state()).toBe('success'))
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('lỗi mạng → error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    render(page())
    pick()
    submit()
    expect((await screen.findByRole('alert')).textContent).toContain('Không kết nối được backend')
    expect(state()).toBe('error')
  })

  it('JSON không đọc được → error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('invalid json')))
    render(page())
    pick()
    submit()
    expect((await screen.findByRole('alert')).textContent).toContain('Không thể đọc kết quả')
  })

  it.each(['checking', 'loading', 'offline'] as const)('backend %s: không gọi predict', (status) => {
    render(page(status))
    pick()
    submit()
    expect(fetch).not.toHaveBeenCalled()
    expect(state()).toBe('idle')
  })

  it('file sai không gọi predict', () => {
    render(page())
    pick('x.pdf', 'application/pdf')
    submit()
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('timeout hủy request, chuyển error và bỏ qua phản hồi trễ', async () => {
    vi.useFakeTimers()
    let resolve!: (value: Response) => void
    const mock = vi.fn<typeof fetch>(() => new Promise((r) => { resolve = r }))
    vi.stubGlobal('fetch', mock)
    render(page())
    pick()
    submit()
    await act(async () => { vi.advanceTimersByTime(PREDICT_TIMEOUT_MS) })
    expect(state()).toBe('error')
    expect(screen.getByRole('alert').textContent).toContain('60 giây')
    expect(mock.mock.calls[0][1]?.signal?.aborted).toBe(true)
    await act(async () => resolve(json(emptyResult)))
    expect(state()).toBe('error')
  })

  it('đổi ảnh hủy request cũ, phản hồi cũ không ghi đè request mới', async () => {
    const resolvers: ((value: Response) => void)[] = []
    const mock = vi.fn<typeof fetch>(() => new Promise((r) => { resolvers.push(r) }))
    vi.stubGlobal('fetch', mock)
    render(page())
    pick()
    submit()
    pick('b.png')
    expect(state()).toBe('idle')
    expect(mock.mock.calls[0][1]?.signal?.aborted).toBe(true)
    submit()
    await act(async () => resolvers[0](json(emptyResult)))
    expect(state()).toBe('loading')
    await act(async () => resolvers[1](json(emptyResult)))
    expect(state()).toBe('success')
  })

  it('bỏ ảnh hoặc rời trang hủy request và dọn timer', () => {
    vi.useFakeTimers()
    const mock = vi.fn<typeof fetch>(() => new Promise(() => {}))
    vi.stubGlobal('fetch', mock)
    const { unmount } = render(page())
    pick()
    submit()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ảnh' }))
    expect(state()).toBe('idle')
    expect(mock.mock.calls[0][1]?.signal?.aborted).toBe(true)
    pick()
    submit()
    unmount()
    expect(mock.mock.calls[1][1]?.signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})
