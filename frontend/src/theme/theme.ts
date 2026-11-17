/**
 * T11: chế độ sáng / tối.
 * Lần đầu theo hệ điều hành (prefers-color-scheme); khi người dùng bấm nút thì nhớ lựa chọn trong localStorage.
 * Script nhỏ trong index.html áp dụng giao diện TRƯỚC khi React chạy để không nháy sai màu;
 * script đó phải dùng cùng khoá THEME_STORAGE_KEY và cùng thuộc tính data-theme như file này.
 */
export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'theme'
export const DARK_QUERY = '(prefers-color-scheme: dark)'

const isTheme = (value: unknown): value is Theme => value === 'light' || value === 'dark'

/** Lựa chọn đã lưu; null nếu chưa chọn, dữ liệu lạ hoặc trình duyệt chặn localStorage */
export function readStoredTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isTheme(value) ? value : null
  } catch {
    return null
  }
}

export function storeTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Không lưu được (ẩn danh / bị chặn): vẫn đổi giao diện cho phiên hiện tại
  }
}

export function systemTheme(): Theme {
  try {
    return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

export const initialTheme = (): Theme => readStoredTheme() ?? systemTheme()

/** Gắn data-theme lên <html> (CSS đổi bộ màu theo thuộc tính này) + color-scheme cho thanh cuộn, ô nhập */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
}
