import { useTheme } from '../theme/useTheme'
import { MoonIcon, SunIcon } from './icons'

/** T11: nút bật/tắt chế độ tối trên Header (chỉ có icon nên phải có aria-label) */
export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label="Chế độ tối"
      aria-pressed={dark}
      title={dark ? 'Đang dùng chế độ tối. Bấm để chuyển sang chế độ sáng' : 'Đang dùng chế độ sáng. Bấm để chuyển sang chế độ tối'}
      onClick={toggle}
    >
      {dark ? <MoonIcon size={20} /> : <SunIcon size={20} />}
    </button>
  )
}
