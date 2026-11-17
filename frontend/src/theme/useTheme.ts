import { useCallback, useEffect, useState } from 'react'
import { applyTheme, DARK_QUERY, initialTheme, readStoredTheme, storeTheme, THEME_STORAGE_KEY, type Theme } from './theme'

/** Giao diện hiện tại + đổi giao diện. Chưa chọn thì đi theo hệ điều hành (kể cả khi HĐH đổi lúc đang mở). */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    // HĐH đổi sáng/tối: chỉ theo khi người dùng chưa tự chọn
    let media: MediaQueryList | null = null
    try {
      media = window.matchMedia?.(DARK_QUERY) ?? null
    } catch {
      media = null
    }
    const onSystem = (e: MediaQueryListEvent) => {
      if (!readStoredTheme()) setTheme(e.matches ? 'dark' : 'light')
    }
    // Tab khác đổi giao diện: đồng bộ theo
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY || e.key === null) setTheme(initialTheme())
    }
    media?.addEventListener?.('change', onSystem)
    window.addEventListener('storage', onStorage)
    return () => {
      media?.removeEventListener?.('change', onSystem)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const toggle = useCallback(() => {
    setTheme((current) => {
      const next: Theme = current === 'dark' ? 'light' : 'dark'
      storeTheme(next)
      return next
    })
  }, [])

  return { theme, toggle }
}
