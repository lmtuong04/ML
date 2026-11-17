import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { stubSystemTheme } from '../theme/testUtils'
import { THEME_STORAGE_KEY } from '../theme/theme'

const healthy = { status: 'ok', model_loaded: true, detector: 'd.pt', classifier: 'c.pt' }
const root = document.documentElement

const renderApp = (path = '/') =>
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
const toggle = () => screen.getByRole('button', { name: 'Chế độ tối' })

beforeEach(() => {
  localStorage.clear()
  root.removeAttribute('data-theme')
  window.scrollTo = vi.fn() as typeof window.scrollTo
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(healthy), { headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Nút chế độ tối trên Header (T11)', () => {
  it('lần đầu theo HĐH tối: nút đang bật, <html data-theme="dark">', () => {
    stubSystemTheme(true)
    renderApp()
    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(root.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull() // chưa chọn thì không lưu gì
  })

  it('lần đầu theo HĐH sáng', () => {
    stubSystemTheme(false)
    renderApp()
    expect(toggle().getAttribute('aria-pressed')).toBe('false')
    expect(root.dataset.theme).toBe('light')
  })

  it('bấm nút: đổi giao diện + nhớ lựa chọn; tải lại trang vẫn giữ, kể cả khi HĐH khác', async () => {
    stubSystemTheme(false)
    const user = userEvent.setup()
    const { unmount } = renderApp()
    await user.click(toggle())
    expect(root.dataset.theme).toBe('dark')
    expect(toggle().getAttribute('aria-pressed')).toBe('true')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    unmount() // "tải lại trang"
    root.removeAttribute('data-theme')
    renderApp('/history')
    expect(root.dataset.theme).toBe('dark')

    await user.click(toggle())
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(root.dataset.theme).toBe('light')
  })

  it('dùng được bằng bàn phím (Tab tới nút, Enter / Space để đổi)', async () => {
    stubSystemTheme(false)
    const user = userEvent.setup()
    renderApp()
    toggle().focus()
    await user.keyboard('{Enter}')
    expect(root.dataset.theme).toBe('dark')
    await user.keyboard(' ')
    expect(root.dataset.theme).toBe('light')
  })

  it('chưa chọn: HĐH đổi sáng/tối lúc đang mở thì app đổi theo; đã chọn thì giữ lựa chọn', async () => {
    const setSystem = stubSystemTheme(false)
    const user = userEvent.setup()
    renderApp()
    act(() => setSystem(true))
    expect(root.dataset.theme).toBe('dark')

    await user.click(toggle()) // chọn sáng
    act(() => setSystem(true))
    expect(root.dataset.theme).toBe('light')
  })

  it('tab khác đổi giao diện -> tab này đổi theo', () => {
    stubSystemTheme(false)
    renderApp()
    localStorage.setItem(THEME_STORAGE_KEY, 'dark')
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' })) })
    expect(root.dataset.theme).toBe('dark')
  })

  it('localStorage bị chặn: vẫn đổi được trong phiên, không sập', async () => {
    stubSystemTheme(false)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    const user = userEvent.setup()
    renderApp()
    await user.click(toggle())
    expect(root.dataset.theme).toBe('dark')
  })
})
