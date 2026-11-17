import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import indexHtml from '../index.html?raw'
import App from './App'
import { createMemoryStore, setHistoryStore } from './history/store'
import css from './index.css?raw'

/** Chữ trên giao diện hướng tới người dùng phổ thông: không còn từ kỹ thuật hay dấu vết đồ án */

const healthy = { status: 'ok', model_loaded: true, detector: 'd.pt', classifier: 'c.pt' }
const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } })
const SERVERS = {
  online: () => json(healthy),
  loading: () => json({ ...healthy, model_loaded: false }),
  offline: () => Promise.reject(new TypeError('Failed to fetch')),
}
const PILL_LABEL = { online: 'Hệ thống sẵn sàng', loading: 'Đang khởi động', offline: 'Không kết nối được máy chủ' }
const TECH_WORDS = /YOLO|đồ án|backend|\bAPI\b|JSON|pipeline|server|model|webcam|IndexedDB|HTTP\b|piper/i

const renderApp = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const pill = () => screen.getByRole('button', { name: /^Trạng thái hệ thống/ })

/** Chữ người dùng thấy, bỏ phần "Chi tiết kỹ thuật" (được phép giữ thuật ngữ, đã thu gọn) */
function visibleText() {
  const copy = document.body.cloneNode(true) as HTMLElement
  copy.querySelectorAll('details').forEach((d) => d.remove())
  return copy.textContent ?? ''
}

beforeEach(() => {
  localStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  setHistoryStore(createMemoryStore())
})
afterEach(() => {
  cleanup()
  setHistoryStore(undefined)
  vi.unstubAllGlobals()
})

describe('Chữ trên giao diện: không còn từ kỹ thuật', () => {
  const cases = (['/', '/camera', '/history', '/about'] as const)
    .flatMap((path) => (['online', 'loading', 'offline'] as const).map((server) => [path, server] as const))

  it.each(cases)('%s khi máy chủ %s', async (path, server) => {
    vi.stubGlobal('fetch', vi.fn(async () => SERVERS[server]()))
    renderApp(path)
    await within(pill()).findByText(PILL_LABEL[server])
    if (path === '/history') await screen.findByRole('heading', { name: 'Chưa có lịch sử nhận diện' })
    expect(visibleText()).not.toMatch(TECH_WORDS)
  })
})

describe('Tên sản phẩm, header, footer, tiêu đề tab', () => {
  it('header: tên thống nhất, tagline không có "YOLO"; footer: tên + lưu ý tham khảo, không "đồ án" / "API"', () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(healthy)))
    renderApp()
    const brand = screen.getByRole('link', { name: /Nhận diện biển báo/ })
    expect(brand.textContent).toBe('Nhận diện biển báoBiển báo giao thông Việt Nam')
    const footer = screen.getByRole('contentinfo')
    expect(footer.textContent).toMatch(/^Nhận diện biển báo · Kết quả chỉ mang tính tham khảo/)
    expect(footer.textContent).not.toMatch(/đồ án|API|\/api/)
  })

  it('index.html: tiêu đề tab và meta description dùng cùng tên sản phẩm', () => {
    const doc = new DOMParser().parseFromString(indexHtml, 'text/html')
    expect(doc.title).toBe('Nhận diện biển báo · Biển báo giao thông Việt Nam')
    const description = doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? ''
    expect(description).toMatch(/^Nhận diện biển báo giao thông Việt Nam/)
    expect(description).toContain('tham khảo')
    expect(`${doc.title} ${description}`).not.toMatch(TECH_WORDS)
  })
})

describe('Chip trạng thái', () => {
  it('chữ thân thiện; chi tiết kỹ thuật chỉ nằm trong phần mở rộng (mặc định thu gọn)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(healthy)))
    renderApp()
    await within(pill()).findByText('Hệ thống sẵn sàng')
    const popover = document.getElementById(pill().getAttribute('aria-controls')!)!
    expect(popover.textContent).toContain('Bạn có thể nhận diện ảnh và dùng camera.')
    const details = popover.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')?.textContent).toBe('Chi tiết kỹ thuật')
    expect(details.textContent).toContain('GET /health')
  })
})

describe('Trang Lịch sử trống', () => {
  it('chỉ một khung trạng thái trống; link "Nhận diện một ảnh" dùng style nút của app', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(healthy)))
    renderApp('/history')
    const heading = await screen.findByRole('heading', { level: 2, name: 'Chưa có lịch sử nhận diện' })
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'Kết quả đã lưu' })).toBeNull()
    expect(heading.closest('.card')?.className).toContain('history-empty')
    const link = screen.getByRole('link', { name: 'Nhận diện một ảnh' })
    expect(link.className).toBe('btn-primary')
    expect(link.getAttribute('href')).toBe('/')
  })

  it('CSS: link thường dùng màu chủ đạo của app (cả khi đã truy cập), không phải tím mặc định', () => {
    expect(css).toMatch(/(^|\n):where\(a\) \{ color: var\(--accent\);/)
    expect(css).toMatch(/(^|\n):where\(a:visited\) \{ color: var\(--accent\); \}/)
    // Không được có rule a / a:visited trần: độ ưu tiên của nó thắng .btn-primary -> chữ nút trùng màu nền
    expect(css).not.toMatch(/(^|\n)a(:visited)? \{/)
  })
})
