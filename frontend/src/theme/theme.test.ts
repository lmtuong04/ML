import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import indexHtml from '../../index.html?raw'
import { stubSystemTheme } from './testUtils'
import { applyTheme, initialTheme, readStoredTheme, storeTheme, systemTheme, THEME_STORAGE_KEY } from './theme'

/** Chạy đúng script chống nháy trong index.html (không phải bản sao) */
function runInlineScript() {
  const code = /<script id="theme-init">([\s\S]*?)<\/script>/.exec(indexHtml)?.[1]
  expect(code, 'index.html phải có <script id="theme-init">').toBeTruthy()
  new Function(code!)()
}

const root = document.documentElement

beforeEach(() => {
  localStorage.clear()
  root.removeAttribute('data-theme')
  root.style.colorScheme = ''
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('theme: lựa chọn đã lưu và mặc định hệ điều hành', () => {
  it('chưa chọn -> theo hệ điều hành', () => {
    stubSystemTheme(true)
    expect(readStoredTheme()).toBeNull()
    expect(initialTheme()).toBe('dark')
    stubSystemTheme(false)
    expect(initialTheme()).toBe('light')
  })

  it('đã chọn -> lựa chọn thắng hệ điều hành', () => {
    stubSystemTheme(true)
    storeTheme('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(initialTheme()).toBe('light')
  })

  it('giá trị lưu bị hỏng -> bỏ qua, theo hệ điều hành', () => {
    stubSystemTheme(true)
    localStorage.setItem(THEME_STORAGE_KEY, '"dark"')
    expect(readStoredTheme()).toBeNull()
    expect(initialTheme()).toBe('dark')
  })

  it('localStorage bị chặn / không có matchMedia -> không lỗi, mặc định sáng', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    vi.stubGlobal('matchMedia', undefined)
    expect(readStoredTheme()).toBeNull()
    expect(() => storeTheme('dark')).not.toThrow()
    expect(systemTheme()).toBe('light')
  })

  it('applyTheme gắn data-theme + color-scheme lên <html>', () => {
    applyTheme('dark')
    expect(root.dataset.theme).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
    applyTheme('light')
    expect(root.dataset.theme).toBe('light')
  })
})

describe('index.html: script chống nháy chạy trước React', () => {
  it('người dùng mới, HĐH tối -> data-theme="dark" ngay từ đầu', () => {
    stubSystemTheme(true)
    runInlineScript()
    expect(root.dataset.theme).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
  })

  it('người dùng mới, HĐH sáng -> light', () => {
    stubSystemTheme(false)
    runInlineScript()
    expect(root.dataset.theme).toBe('light')
  })

  it('đã chọn sáng trên HĐH tối -> giữ sáng (cùng khoá với theme.ts)', () => {
    stubSystemTheme(true)
    storeTheme('light')
    runInlineScript()
    expect(root.dataset.theme).toBe('light')
  })

  it('giá trị lạ / localStorage bị chặn -> theo HĐH, không ném lỗi', () => {
    stubSystemTheme(true)
    localStorage.setItem(THEME_STORAGE_KEY, 'blue')
    runInlineScript()
    expect(root.dataset.theme).toBe('dark')

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    stubSystemTheme(false)
    expect(() => runInlineScript()).not.toThrow()
    expect(root.dataset.theme).toBe('light')
  })
})
