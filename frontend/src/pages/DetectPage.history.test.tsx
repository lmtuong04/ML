import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HealthContext, type HealthState } from '../health/context'
import { loadHistory } from '../history/service'
import { createMemoryStore, setHistoryStore } from '../history/store'
import DetectPage from './DetectPage'

// jsdom không có canvas: giả lập tạo ảnh thu nhỏ (ảnh test 2000x1331 -> 960x639)
vi.mock('../utils/thumbnail', () => ({
  makeThumbnail: vi.fn(async () => ({
    blob: new Blob(['thumb'], { type: 'image/jpeg' }), width: 960, height: 639, sourceWidth: 2000, sourceHeight: 1331,
  })),
}))

// Response thật của backend cho backend/tests/anh-1-5139.jpg
const demoResult = {
  filename: 'anh-1-5139.jpg', inference_time_ms: 1149.9, total_signs: 2,
  has_warning: true, highest_level: 2, highest_level_name: 'Nguy hiểm',
  signs: [
    { sign_id: 1, code: 'I.423', name: 'Người đi bộ sang ngang', warning: 'Chú ý người đi bộ sang đường',
      level: 1, level_name: 'Chú ý', confidence: 1.0, det_confidence: 0.8235, bbox: [710, 486, 807, 587], top5: [] },
    { sign_id: 2, code: 'P.131a', name: 'Cấm đỗ xe', warning: 'Cấm đỗ xe',
      level: 2, level_name: 'Nguy hiểm', confidence: 0.9984, det_confidence: 0.8035, bbox: [710, 380, 806, 483], top5: [] },
  ],
}
const health: HealthState = { status: 'online', health: null, detail: '', lastChecked: null, retry: vi.fn() }
const page = () => <HealthContext.Provider value={health}><DetectPage /></HealthContext.Provider>
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
const pickAndSubmit = (name = 'anh-1-5139.jpg') => {
  const file = new File(['image'], name, { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Chọn ảnh biển báo'), { target: { files: [file] } })
  fireEvent.click(screen.getByRole('button', { name: /Nhận diện/ }))
}

let store: ReturnType<typeof createMemoryStore>
beforeEach(() => {
  store = createMemoryStore()
  setHistoryStore(store)
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  setHistoryStore(undefined)
  vi.unstubAllGlobals()
})

describe('T10: trang Nhận diện lưu lịch sử', () => {
  it('nhận diện thành công -> lưu đúng 1 bản ghi đủ thông tin', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(demoResult)))
    render(page())
    pickAndSubmit()
    await screen.findByText('Nhận diện thành công: 2 biển báo.')
    await waitFor(() => expect(store.values).toHaveLength(1))
    const [saved] = await loadHistory(store)
    expect(saved).toMatchObject({ fileName: 'anh-1-5139.jpg', totalSigns: 2, highestLevel: 2, inferenceMs: 1149.9 })
    expect(saved.image).toMatchObject({ width: 960, height: 639 })
    expect(saved.signs.map((s) => s.code)).toEqual(['I.423', 'P.131a'])

    // render lại / chờ thêm không lưu trùng
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(store.values).toHaveLength(1)
  })

  it('mỗi lần nhận diện thành công là một mục mới', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(demoResult)))
    render(page())
    pickAndSubmit('a.jpg')
    await waitFor(() => expect(store.values).toHaveLength(1))
    pickAndSubmit('b.jpg')
    await waitFor(() => expect(store.values).toHaveLength(2))
    expect((await loadHistory(store)).map((r) => r.fileName).sort()).toEqual(['a.jpg', 'b.jpg'])
  })

  it('nhận diện lỗi -> không lưu', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'Lỗi' }, 500)))
    render(page())
    pickAndSubmit()
    await screen.findByText('Lỗi')
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(store.values).toHaveLength(0)
  })

  it('lưu lịch sử lỗi không ảnh hưởng kết quả nhận diện', async () => {
    store.put = vi.fn(async () => { throw new Error('io') })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn(async () => json(demoResult)))
    render(page())
    pickAndSubmit()
    await screen.findByText('Nhận diện thành công: 2 biển báo.')
    await waitFor(() => expect(warn).toHaveBeenCalled())
    expect(screen.getByRole('table')).toBeTruthy()
  })
})
