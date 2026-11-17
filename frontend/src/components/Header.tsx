import { Link, NavLink } from 'react-router'
import { CameraIcon, HistoryIcon, ImageIcon, InfoIcon, WarningIcon } from './icons'
import { StatusPill } from './StatusPill'
import { ThemeToggle } from './ThemeToggle'

const NAV_ITEMS = [
  { to: '/', label: 'Nhận diện ảnh', Icon: ImageIcon },
  { to: '/camera', label: 'Camera', Icon: CameraIcon },
  { to: '/history', label: 'Lịch sử', Icon: HistoryIcon },
  { to: '/about', label: 'Giới thiệu', Icon: InfoIcon },
]

export function Header() {
  return (
    <header className="site-header">
      <div className="wrap header-in">
        <Link className="brand" to="/">
          <span className="logo">
            <WarningIcon size={22} />
          </span>
          <span>
            <span className="brand-name">Nhận diện biển báo</span>
            <span className="brand-sub">Biển báo giao thông Việt Nam</span>
          </span>
        </Link>

        <nav className="nav" aria-label="Điều hướng chính">
          {NAV_ITEMS.map(({ to, label, Icon }) => (
            // NavLink tự gắn aria-current="page" cho trang đang mở
            <NavLink key={to} to={to} end>
              <Icon />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="header-tools">
          <ThemeToggle />
          <StatusPill />
        </div>
      </div>
    </header>
  )
}
