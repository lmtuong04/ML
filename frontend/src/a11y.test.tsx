import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { createMemoryStore, setHistoryStore } from './history/store'
import { sign, validRecord } from './history/testFixtures'
import css from './index.css?raw'

/** T11: kiểm tra accessibility chính (bàn phím, focus, ARIA, alt, tương phản, giảm chuyển động) */

const healthy = { status: 'ok', model_loaded: true, detector: 'd.pt', classifier: 'c.pt' }
const renderApp = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

beforeEach(() => {
  localStorage.clear()
  window.scrollTo = vi.fn() as typeof window.scrollTo
  URL.createObjectURL = vi.fn(() => 'blob:a11y')
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(healthy), { headers: { 'Content-Type': 'application/json' } })))
})
afterEach(() => {
  cleanup()
  setHistoryStore(undefined)
  vi.unstubAllGlobals()
})

const accessibleName = (el: Element) =>
  (el.getAttribute('aria-label') ?? '').trim()
  || (el.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim()
  || (el.textContent ?? '').trim()

const records = () => [
  validRecord({ id: 'a', createdAt: 3000, fileName: 'a.jpg', signs: [sign(1, 'P.102', 2, [10, 10, 20, 20])] }),
  validRecord({ id: 'b', createdAt: 2000, fileName: 'b.jpg', signs: [sign(1, 'I.408', 0, [10, 10, 20, 20])] }),
  validRecord({ id: 'c', createdAt: 1000, fileName: 'c.jpg', signs: [], totalSigns: 0, highestLevel: null }),
]

describe('Bàn phím + focus', () => {
  it('Tab đầu tiên tới link "Bỏ qua, tới nội dung chính"; bấm thì focus vào <main>', async () => {
    const user = userEvent.setup()
    renderApp()
    await user.tab()
    const skip = screen.getByRole('link', { name: 'Bỏ qua, tới nội dung chính' })
    expect(document.activeElement).toBe(skip)
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('thứ tự Tab ở trang Nhận diện: bỏ qua -> logo -> 4 mục menu -> chế độ tối -> trạng thái -> Chọn ảnh (ô file ẩn không nhận Tab)', async () => {
    const user = userEvent.setup()
    renderApp()
    const order: string[] = []
    for (let i = 0; i < 9; i++) {
      await user.tab()
      order.push(accessibleName(document.activeElement!))
    }
    expect(order[0]).toBe('Bỏ qua, tới nội dung chính')
    expect(order.slice(2, 6)).toEqual(['Nhận diện ảnh', 'Camera', 'Lịch sử', 'Giới thiệu'])
    expect(order[6]).toBe('Chế độ tối')
    expect(order[7]).toMatch(/^Trạng thái hệ thống/)
    expect(order[8]).toBe('Chọn ảnh')
    expect(screen.getByTestId('file-input').tabIndex).toBe(-1)
  })

  it('chuyển trang bằng menu: focus chuyển vào nội dung trang mới (không kẹt ở menu)', async () => {
    const user = userEvent.setup()
    renderApp()
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    within(nav).getByRole('link', { name: 'Giới thiệu' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Giới thiệu')
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('popover trạng thái: Esc đóng và trả focus về nút', async () => {
    const user = userEvent.setup()
    renderApp()
    const pill = screen.getByRole('button', { name: /Trạng thái hệ thống/ })
    pill.focus()
    await user.keyboard('{Enter}')
    expect(pill.getAttribute('aria-expanded')).toBe('true')
    await user.tab()
    expect(accessibleName(document.activeElement!)).toBe('Kiểm tra lại ngay')
    await user.keyboard('{Escape}')
    expect(pill.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(pill)
  })
})

describe('Lịch sử: hộp xác nhận xoá và focus sau khi xoá', () => {
  it('Xoá tất cả: focus vào "Huỷ" (lựa chọn an toàn); Esc huỷ và trả focus về nút "Xoá tất cả"', async () => {
    setHistoryStore(createMemoryStore(records()))
    const user = userEvent.setup()
    renderApp('/history')
    const clearButton = await screen.findByRole('button', { name: 'Xoá tất cả' })
    await user.click(clearButton)
    const dialog = screen.getByRole('group', { name: 'Xác nhận xoá tất cả' })
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy()
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toContain('3 mục')
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Huỷ' }))

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: 'Xác nhận xoá tất cả' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Xoá tất cả' }))
  })

  it('Xoá hết: thông báo qua vùng aria-live, focus về tiêu đề danh sách', async () => {
    setHistoryStore(createMemoryStore(records()))
    const user = userEvent.setup()
    renderApp('/history')
    await user.click(await screen.findByRole('button', { name: 'Xoá tất cả' }))
    await user.click(screen.getByRole('button', { name: 'Xoá hết' }))
    await screen.findByText(/Chưa có lịch sử/)
    const live = screen.getAllByRole('status').find((el) => el.textContent === 'Đã xoá toàn bộ lịch sử.')
    expect(live?.getAttribute('aria-live')).toBe('polite')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Chưa có lịch sử nhận diện' }))
  })

  it('Xoá một mục: focus sang mục kế tiếp, mục cuối thì sang mục trước, hết mục thì về tiêu đề', async () => {
    setHistoryStore(createMemoryStore(records()))
    renderApp('/history')
    const list = await screen.findByRole('list', { name: 'Danh sách lịch sử nhận diện' })
    const selectOf = (name: string) => within(list).getByRole('button', { name: new RegExp(`^${name}`) })

    fireEvent.click(within(list).getByRole('button', { name: /^Xoá a\.jpg/ }))
    await waitFor(() => expect(document.activeElement).toBe(selectOf('b.jpg')))
    expect(screen.getAllByRole('status').some((el) => el.textContent === 'Đã xoá a.jpg.')).toBe(true)

    fireEvent.click(within(list).getByRole('button', { name: /^Xoá c\.jpg/ }))
    await waitFor(() => expect(document.activeElement).toBe(selectOf('b.jpg')))
    expect(within(list).queryByRole('button', { name: /^c\.jpg/ })).toBeNull()

    await act(async () => { fireEvent.click(within(list).getByRole('button', { name: /^Xoá b\.jpg/ })) })
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Chưa có lịch sử nhận diện' })))
  })
})

describe('ARIA, nhãn và alt trên mọi trang', () => {
  it.each(['/', '/camera', '/history', '/about'])('%s: mọi nút / link có tên, mọi ảnh có alt, icon SVG bị ẩn với trình đọc màn hình', async (path) => {
    setHistoryStore(createMemoryStore(records()))
    renderApp(path)
    if (path === '/history') await screen.findByRole('list', { name: 'Danh sách lịch sử nhận diện' })
    for (const el of document.querySelectorAll('button, a[href]')) {
      expect(accessibleName(el), el.outerHTML.slice(0, 80)).not.toBe('')
    }
    for (const img of document.querySelectorAll('img')) expect(img.hasAttribute('alt')).toBe(true)
    for (const svg of document.querySelectorAll('svg')) expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('nút chỉ có icon (chế độ tối) có nhãn + aria-pressed', () => {
    renderApp()
    const toggle = screen.getByRole('button', { name: 'Chế độ tối' })
    expect(toggle.textContent).toBe('')
    expect(toggle.getAttribute('aria-pressed')).toMatch(/^(true|false)$/)
  })

  it('kết quả nhận diện được thông báo qua aria-live; vùng kết quả báo aria-busy khi đang xử lý', () => {
    renderApp()
    const card = screen.getByRole('heading', { name: 'Kết quả' }).parentElement!
    const live = within(card).getByRole('status')
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(card.getAttribute('aria-busy')).toBe('false')
  })
})

// ===== CSS: tương phản WCAG AA và prefers-reduced-motion (đọc đúng file index.css đang dùng) =====

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, selector).toBeGreaterThanOrEqual(0)
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]))
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const LIGHT = tokens(':root')
const DARK = { ...LIGHT, ...tokens(":root[data-theme='dark']") }
const WHITE = '#ffffff'

// [chữ, nền] — mọi cặp đang dùng cho chữ trong giao diện
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'bg'], ['ink', 'surface'], ['ink', 'surface-2'], ['ink', 'accent-soft'],
  ['muted', 'bg'], ['muted', 'surface'], ['muted', 'surface-2'], ['muted', 'hover'], ['muted', 'accent-soft'],
  ['nav-fg', 'surface'], ['nav-fg', 'hover'], ['accent', 'surface'], ['accent', 'accent-soft'], ['accent', 'bg'],
  ['ok-fg', 'ok-bg'], ['warn-fg', 'warn-bg'], ['err-fg', 'err-bg'], ['neutral-fg', 'neutral-bg'],
  ['ok-fg', 'surface'], ['warn-fg', 'surface'], ['err-fg', 'surface'],
]
// nền đặc có chữ trắng: nút Xoá hết, nhãn bbox xanh / cam / đỏ
const WHITE_ON = ['danger-bg', 'ok-solid', 'warn-solid', 'err-solid', 'neutral-solid']

describe.each([['sáng', LIGHT], ['tối', DARK]] as const)('Tương phản WCAG AA – chế độ %s', (_, t) => {
  it.each(TEXT_PAIRS)('chữ --%s trên nền --%s >= 4.5:1', (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5)
  })
  it.each(WHITE_ON)('chữ trắng trên --%s >= 4.5:1', (bg) => {
    expect(contrast(WHITE, t[bg])).toBeGreaterThanOrEqual(4.5)
  })
  it('viền focus --focus nổi rõ trên mọi nền (>= 3:1, tiêu chí 1.4.11)', () => {
    for (const bg of ['bg', 'surface', 'surface-2', 'accent-soft', 'warn-bg', 'err-bg']) {
      expect(contrast(t.focus, t[bg]), bg).toBeGreaterThanOrEqual(3)
    }
  })
  it('nút chính (chữ trắng trên xanh #1846a8) >= 4.5:1', () => {
    expect(contrast(WHITE, '#1846a8')).toBeGreaterThanOrEqual(4.5)
  })
})

describe('CSS: focus và giảm chuyển động', () => {
  it('có viền focus-visible dùng --focus', () => {
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:\s*3px solid var\(--focus\)/)
  })
  it('prefers-reduced-motion: tắt animation/transition', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(block).toMatch(/animation-duration:\s*0\.01ms !important/)
    expect(block).toMatch(/transition-duration:\s*0\.01ms !important/)
  })
  it('nhãn bbox dùng nền đậm cố định (không dùng --lv-dot sáng)', () => {
    expect(css).toMatch(/\.bbox-tag \{[^}]*background: var\(--lv-solid/)
  })
})
