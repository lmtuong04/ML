import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HealthContext, type HealthState } from '../health/context'
import DetectPage from './DetectPage'

// Response thật của backend (POST /predict với backend/tests/anh-1-5139.jpg, ảnh 2000x1331)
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
const emptyResult = { ...demoResult, total_signs: 0, has_warning: false, highest_level: 0, highest_level_name: 'Thông tin', signs: [] }

const health: HealthState = { status: 'online', health: null, detail: '', lastChecked: null, retry: vi.fn() }
const page = () => <HealthContext.Provider value={health}><DetectPage /></HealthContext.Provider>
const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200 })
const pickAndSubmit = () => {
  const file = new File(['image'], 'anh-1-5139.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Chọn ảnh biển báo'), { target: { files: [file] } })
  fireEvent.click(screen.getByRole('button', { name: 'Nhận diện' }))
}
const resultImage = () => screen.findByAltText(/^Ảnh kết quả nhận diện/) as Promise<HTMLImageElement>
const loadImage = (img: HTMLImageElement, width: number, height: number) => {
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: width })
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: height })
  fireEvent.load(img)
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('T7 + T8 trên trang Nhận diện', () => {
  it('ảnh test: banner đỏ, bảng I.423 (Chú ý) + P.131a (Nguy hiểm), 2 khung trên ảnh', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(demoResult)))
    render(page())
    pickAndSubmit()
    const img = await resultImage()

    const alert = screen.getByRole('alert')
    expect(alert.dataset.level).toBe('2')
    expect(alert.textContent).toContain('Cảnh báo: Nguy hiểm')

    const rows = within(screen.getByRole('table')).getAllByRole<HTMLTableRowElement>('row').slice(1)
    expect(rows.map((r) => [r.cells[1].querySelector('.sign-code')!.textContent, r.cells[2].textContent]))
      .toEqual([['P.131a', 'Nguy hiểm'], ['I.423', 'Chú ý']])

    loadImage(img, 2000, 1331)
    const boxes = await screen.findAllByTestId('bbox')
    expect(boxes.map((b) => b.textContent)).toEqual(['#1 I.423', '#2 P.131a'])
    expect(parseFloat(boxes[1].style.left)).toBeCloseTo(35.5, 4)
  })

  it('không phát hiện biển: thông báo + banner trung tính, ảnh không có khung, không có bảng', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(emptyResult)))
    render(page())
    pickAndSubmit()
    const img = await resultImage()
    loadImage(img, 800, 600)
    expect(screen.getByText('Không phát hiện biển báo trong ảnh.')).toBeTruthy()
    expect(document.querySelector('.alert-banner')!.getAttribute('data-level')).toBe('none')
    expect(screen.queryAllByTestId('bbox')).toHaveLength(0)
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('đổi ảnh: kết quả cũ (banner, khung, bảng) biến mất', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(demoResult)))
    render(page())
    pickAndSubmit()
    await resultImage()
    fireEvent.change(screen.getByLabelText('Chọn ảnh biển báo'), {
      target: { files: [new File(['x'], 'b.png', { type: 'image/png' })] },
    })
    expect(screen.queryByAltText(/^Ảnh kết quả nhận diện/)).toBeNull()
    expect(document.querySelector('.alert-banner')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })
})
