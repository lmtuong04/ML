import { vi } from 'vitest'

/**
 * Giả lập prefers-color-scheme của hệ điều hành (jsdom không có matchMedia).
 * Trả về hàm đổi chế độ HĐH lúc đang chạy (phát sự kiện change như trình duyệt thật).
 */
export function stubSystemTheme(dark: boolean) {
  let current = dark
  const listeners = new Set<(e: MediaQueryListEvent) => void>()
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    get matches() { return query === '(prefers-color-scheme: dark)' && current },
    media: query,
    addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
  })))
  return (nextDark: boolean) => {
    current = nextDark
    listeners.forEach((fn) => fn({ matches: nextDark } as MediaQueryListEvent))
  }
}
