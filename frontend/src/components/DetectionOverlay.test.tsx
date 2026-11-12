import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sign } from '../api/types'
import { DetectionOverlay } from './DetectionOverlay'

const sign = (sign_id: number, code: string, level: Sign['level'], bbox: Sign['bbox']): Sign => ({
  sign_id, code, name: code, warning: code, level, level_name: '', confidence: 1, det_confidence: 1, bbox, top5: [],
})
// Response thật của backend cho backend/tests/anh-1-5139.jpg (ảnh 2000x1331)
const DEMO_SIGNS = [
  sign(1, 'I.423', 1, [710, 486, 807, 587]),
  sign(2, 'P.131a', 2, [710, 380, 806, 483]),
]
const file = new File(['image'], 'anh-1-5139.jpg', { type: 'image/jpeg' })
/** Phần đầu JPEG: SOI + APP1 Exif (big-endian) với Orientation = 6 */
const jpegWithOrientation6 = () => new Uint8Array([
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
  0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
  0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0xff, 0xda, 0x00, 0x02,
])

/** jsdom không giải mã ảnh: giả lập kích thước gốc rồi bắn sự kiện load */
const loadImage = (width: number, height: number) => {
  const img = screen.getByRole('img') as HTMLImageElement
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: width })
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: height })
  fireEvent.load(img)
}
const boxes = () => screen.queryAllByTestId('bbox')
/** Khung chỉ vẽ sau khi đọc xong cờ EXIF (bất đồng bộ) */
const waitBoxes = async (n: number) => {
  await waitFor(() => expect(boxes()).toHaveLength(n))
  return boxes()
}
const pct = (el: HTMLElement, prop: 'left' | 'top' | 'width' | 'height') => parseFloat(el.style[prop])
const stage = () => screen.getByTestId('detection-overlay').querySelector<HTMLElement>('.overlay-stage')!

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:result')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('T7: DetectionOverlay', () => {
  it('chưa biết kích thước ảnh thì chưa vẽ khung (tránh khung lệch)', () => {
    render(<DetectionOverlay file={file} signs={DEMO_SIGNS} />)
    expect((screen.getByRole('img') as HTMLImageElement).src).toBe('blob:result')
    expect(boxes()).toHaveLength(0)
    expect(stage().dataset.ready).toBeUndefined()
  })

  it('ảnh demo ngang 2000x1331: khung đặt theo % ảnh gốc, màu theo mức', async () => {
    render(<DetectionOverlay file={file} signs={DEMO_SIGNS} />)
    loadImage(2000, 1331)
    const [i423, p131a] = await waitBoxes(2)
    expect(pct(i423, 'left')).toBeCloseTo((710 / 2000) * 100, 4)
    expect(pct(i423, 'top')).toBeCloseTo((486 / 1331) * 100, 4)
    expect(pct(i423, 'width')).toBeCloseTo((97 / 2000) * 100, 4)
    expect(pct(i423, 'height')).toBeCloseTo((101 / 1331) * 100, 4)
    expect(pct(p131a, 'top')).toBeCloseTo((380 / 1331) * 100, 4)
    expect(i423.className).toContain('bbox-1')
    expect(p131a.className).toContain('bbox-2')
    expect(i423.textContent).toBe('#1 I.423')
    expect(p131a.textContent).toBe('#2 P.131a')
  })

  it('khung ảnh giữ đúng tỉ lệ gốc và co theo màn hình (ảnh ngang và ảnh dọc)', async () => {
    const { unmount } = render(<DetectionOverlay file={file} signs={DEMO_SIGNS} />)
    loadImage(2000, 1331)
    expect(stage().dataset.ready).toBe('true')
    expect(stage().style.aspectRatio).toBe('2000 / 1331')
    expect(stage().style.width).toContain(`${2000 / 1331}`)
    unmount()

    render(<DetectionOverlay file={file} signs={[sign(1, 'W.201a', 1, [60, 400, 240, 800])]} />)
    loadImage(600, 1600)
    expect(stage().style.aspectRatio).toBe('600 / 1600')
    expect(stage().style.width).toBe('min(100%, calc(var(--overlay-max-h) * 0.375))')
    const [box] = await waitBoxes(1)
    expect([pct(box, 'left'), pct(box, 'top'), pct(box, 'width'), pct(box, 'height')]).toEqual([10, 25, 30, 25])
  })

  it('vị trí khung chỉ dùng %: không có toạ độ pixel nào phụ thuộc kích thước màn hình', async () => {
    render(<DetectionOverlay file={file} signs={DEMO_SIGNS} />)
    loadImage(2000, 1331)
    for (const box of await waitBoxes(2)) {
      for (const prop of ['left', 'top', 'width', 'height'] as const) expect(box.style[prop]).toMatch(/%$/)
    }
  })

  it('bỏ qua bbox hỏng; nhãn nằm bên phải khung, khung sát mép phải thì nhãn sang trái', async () => {
    const broken = { ...sign(3, 'X', 0, [0, 0, 0, 0]), bbox: undefined } as unknown as Sign
    render(<DetectionOverlay file={file} signs={[sign(1, 'R.122', 2, [10, 2, 50, 40]), broken, sign(2, 'P.102', 2, [80, 10, 98, 30])]} />)
    loadImage(100, 100)
    const tags = (await waitBoxes(2)).map((b) => b.querySelector('.bbox-tag')!.className)
    expect(tags).toEqual(['bbox-tag', 'bbox-tag left'])
  })

  it('không có biển: vẫn hiện ảnh, không có khung', () => {
    render(<DetectionOverlay file={file} signs={[]} />)
    loadImage(800, 600)
    expect(screen.getByRole('img').getAttribute('alt')).toContain('0 biển báo')
    expect(boxes()).toHaveLength(0)
  })

  it('ảnh dọc từ điện thoại (pixel ngang 2000x1331 + EXIF xoay 90°): khung theo ảnh đã xoay', async () => {
    const exif6 = new File([jpegWithOrientation6()], 'phone.jpg', { type: 'image/jpeg' })
    render(<DetectionOverlay file={exif6} signs={DEMO_SIGNS} />)
    loadImage(1331, 2000) // trình duyệt báo kích thước sau khi xoay
    const [i423] = await waitBoxes(2)
    // [710, 486, 807, 587] thô -> [1331-587, 710, 1331-486, 807] sau khi xoay 90° chiều kim đồng hồ
    expect(pct(i423, 'left')).toBeCloseTo((744 / 1331) * 100, 4)
    expect(pct(i423, 'top')).toBeCloseTo((710 / 2000) * 100, 4)
    expect(pct(i423, 'width')).toBeCloseTo((101 / 1331) * 100, 4)
    expect(pct(i423, 'height')).toBeCloseTo((97 / 2000) * 100, 4)
  })

  it('camera đổi frame: giữ ảnh và khung cũ tới khi ảnh mới tải xong, không vẽ bbox lệch', async () => {
    let n = 0
    URL.createObjectURL = vi.fn(() => `blob:frame-${++n}`)
    const { rerender } = render(<DetectionOverlay file={file} signs={DEMO_SIGNS} />)
    loadImage(2000, 1331)
    await waitBoxes(2)

    const next = new File(['frame-2'], 'webcam.jpg', { type: 'image/jpeg' })
    rerender(<DetectionOverlay file={next} signs={[sign(1, 'W.201a', 1, [0, 0, 100, 100])]} />)
    expect((screen.getByRole('img') as HTMLImageElement).getAttribute('src')).toBe('blob:frame-2')
    expect(stage().dataset.ready).toBe('true')
    expect(stage().style.aspectRatio).toBe('2000 / 1331')
    expect(boxes()).toHaveLength(0)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:frame-1')

    loadImage(2000, 1331)
    const [box] = await waitBoxes(1)
    expect(box.textContent).toBe('#1 W.201a')
  })

  it('giải phóng object URL khi rời trang', () => {
    const { unmount } = render(<DetectionOverlay file={file} signs={DEMO_SIGNS} />)
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:result')
  })
})
