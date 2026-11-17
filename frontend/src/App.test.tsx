import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const healthy = { status: 'ok', model_loaded: true, detector: 'd.pt', classifier: 'c.pt' }

const renderApp = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

const pill = () => screen.getByRole('button', { name: /Trạng thái hệ thống/ })

// jsdom không hỗ trợ cuộn trang (Layout cuộn lên đầu khi đổi trang)
beforeEach(() => {
  window.scrollTo = vi.fn() as typeof window.scrollTo
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Layout & điều hướng (T4)', () => {
  it('chuyển trang qua menu và đánh dấu trang hiện tại', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(healthy)))
    const user = userEvent.setup()
    renderApp()
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nhận diện biển báo từ ảnh')
    expect(within(nav).getByRole('link', { name: /Nhận diện ảnh/ }).getAttribute('aria-current')).toBe('page')

    await user.click(within(nav).getByRole('link', { name: /Giới thiệu/ }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Giới thiệu')
    expect(within(nav).getByRole('link', { name: /Giới thiệu/ }).getAttribute('aria-current')).toBe('page')

    await user.click(within(nav).getByRole('link', { name: /Camera/ }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Camera trực tiếp')
  })

  it('đường dẫn lạ chuyển về trang nhận diện', () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(healthy)))
    renderApp('/khong-ton-tai')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Nhận diện biển báo từ ảnh')
  })

  it('backend hoạt động -> header báo "Hệ thống sẵn sàng", không có banner', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => json(healthy))
    vi.stubGlobal('fetch', fetchMock)
    renderApp()

    expect(await within(pill()).findByText('Hệ thống sẵn sàng')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/health')
  })

  it('model chưa nạp xong -> header báo "Đang khởi động"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ ...healthy, model_loaded: false })))
    renderApp()
    expect(await within(pill()).findByText('Đang khởi động')).toBeTruthy()
  })

  it('tắt backend (lỗi mạng) -> header báo "Không kết nối được máy chủ" + banner', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }))
    renderApp()

    expect(await within(pill()).findByText('Không kết nối được máy chủ')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Không kết nối được máy chủ')
  })

  it('tắt backend khi chạy qua proxy Vite (HTTP 500) -> vẫn báo "Không kết nối được máy chủ"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })))
    renderApp()
    expect(await within(pill()).findByText('Không kết nối được máy chủ')).toBeTruthy()
  })

  it('bấm "Thử lại" khi backend đã bật lại -> trở về "Hệ thống sẵn sàng"', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch')
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderApp()
    await within(pill()).findByText('Không kết nối được máy chủ')

    fetchMock.mockImplementation(async () => json(healthy))
    await user.click(screen.getByRole('button', { name: 'Thử lại' }))

    expect(await within(pill()).findByText('Hệ thống sẵn sàng')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
