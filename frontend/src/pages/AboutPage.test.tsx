import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import AboutPage from './AboutPage'

const renderAbout = () => render(<MemoryRouter><AboutPage /></MemoryRouter>)
const section = (name: string) => screen.getByRole('heading', { level: 2, name }).closest('section')!

beforeEach(() => {
  window.scrollTo = vi.fn() as typeof window.scrollTo
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Trang /about cho người dùng phổ thông', () => {
  it('đủ các phần theo thứ tự; không còn phần kỹ thuật / đồ án', () => {
    renderAbout()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Giới thiệu')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Cách dùng', '3 mức cảnh báo', 'Biển báo được hỗ trợ', 'Lưu ý khi sử dụng', 'Quyền riêng tư',
    ])
    const text = document.body.textContent ?? ''
    for (const word of ['Đề tài', 'Pipeline', 'Công nghệ', 'giai đoạn', 'Trang tạm']) expect(text).not.toContain(word)
    expect(text).not.toMatch(/YOLO|PyTorch|FastAPI|Ultralytics|backend|sign_info|JSON|Kaggle|đồ án|môn học|@/i)
  })

  it('Cách dùng: 3 bước + nút điều hướng nhanh', () => {
    renderAbout()
    const howto = section('Cách dùng')
    const steps = within(howto).getAllByRole('listitem').map((li) => li.querySelector('strong')?.textContent)
    expect(steps).toEqual(['Chọn ảnh', 'Bấm Nhận diện', 'Xem kết quả'])
    const nav = within(howto).getByRole('navigation', { name: 'Bắt đầu sử dụng' })
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/', '/camera', '/history'])
  })

  it('3 mức cảnh báo có chữ (không chỉ màu), ví dụ dễ hiểu, không có chú thích kỹ thuật', () => {
    renderAbout()
    const levels = section('3 mức cảnh báo')
    const cards = within(levels).getAllByRole('listitem')
    expect(cards.map((c) => c.querySelector('.level')?.textContent)).toEqual(['Thông tin', 'Chú ý', 'Nguy hiểm'])
    expect(cards.map((c) => c.dataset.level)).toEqual(['0', '1', '2'])
    expect(cards[0].textContent).toContain('xanh')
    expect(cards[1].textContent).toContain('cam')
    expect(cards[2].textContent).toContain('đỏ')
    expect(cards[2].textContent).toContain('Cấm đi ngược chiều')
    expect(levels.textContent).not.toMatch(/[A-Z]{1,2}\.\d{3}/) // không còn mã kiểu P.102
  })

  it('Biển báo được hỗ trợ: 187 loại, 6 nhóm cộng đủ 187, QCVN nhắc một dòng nhỏ', () => {
    renderAbout()
    const signs = section('Biển báo được hỗ trợ')
    expect(signs.textContent).toContain('187 loại')
    const groups = within(signs).getAllByRole('listitem')
    expect(groups).toHaveLength(6)
    const counts = groups.map((li) => Number(/(\d+) loại/.exec(li.textContent ?? '')?.[1]))
    expect(counts.reduce((a, b) => a + b, 0)).toBe(187)
    expect(groups[0].textContent).toContain('Biển cấm')
    const qcvn = within(signs).getAllByText(/QCVN 41:2019\/BGTVT/)
    expect(qcvn).toHaveLength(1)
    expect(qcvn[0].className).toContain('hint')
  })

  it('Lưu ý khi sử dụng: chỉ mang tính tham khảo, ảnh kém có thể nhận sai, có mẹo chụp rõ', () => {
    renderAbout()
    const notes = section('Lưu ý khi sử dụng').textContent
    expect(notes).toContain('chỉ mang tính tham khảo')
    expect(notes).toContain('không thay thế việc tự quan sát')
    expect(notes).toMatch(/mờ.*thiếu sáng.*quá nhỏ.*che khuất/)
    expect(notes).toContain('Mẹo để ảnh rõ')
  })

  it('Quyền riêng tư: máy chủ không lưu ảnh; lịch sử chỉ trên trình duyệt này và xoá được', () => {
    renderAbout()
    const privacy = section('Quyền riêng tư')
    expect(privacy.textContent).toContain('không lưu ảnh lại')
    expect(privacy.textContent).toContain('chỉ lưu trên trình duyệt này')
    expect(privacy.textContent).toMatch(/xoá từng mục hoặc xoá tất cả/)
    expect(within(privacy).getByRole('link', { name: 'Lịch sử' }).getAttribute('href')).toBe('/history')
  })

  it('menu có mục "Giới thiệu" dẫn tới /about; nút nhanh dẫn tới trang chức năng', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })))
    const user = userEvent.setup()
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    await user.click(within(nav).getByRole('link', { name: 'Giới thiệu' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Giới thiệu')

    const start = screen.getByRole('navigation', { name: 'Bắt đầu sử dụng' })
    await user.click(within(start).getByRole('link', { name: 'Xem lịch sử' }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lịch sử nhận diện')
  })
})
