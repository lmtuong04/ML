import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { API_BASE } from '../api/client'
import { Header } from './Header'
import { StatusBanner } from './StatusBanner'

/** Khung chung cho mọi trang: Header + banner trạng thái + nội dung trang + footer */
export function Layout() {
  const { pathname } = useLocation()

  // Chuyển trang thì cuộn lên đầu
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [pathname])

  return (
    <div className="app">
      <Header />
      <StatusBanner />
      <main className="wrap main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="wrap footer-in">
          <span>Nhận diện Biển báo · đồ án</span>
          <span className="mono">API: {API_BASE}</span>
        </div>
      </footer>
    </div>
  )
}
