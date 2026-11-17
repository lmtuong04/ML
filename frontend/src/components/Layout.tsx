import { useEffect, useRef, type MouseEvent } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Header } from './Header'
import { StatusBanner } from './StatusBanner'

/** Khung chung cho mọi trang: Header + banner trạng thái + nội dung trang + footer */
export function Layout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const shownPath = useRef(pathname)

  // Chuyển trang thì cuộn lên đầu; T11: đưa focus về vùng nội dung để bàn phím / trình đọc màn hình
  // bắt đầu ở trang mới (lần tải đầu thì giữ focus mặc định của trình duyệt)
  useEffect(() => {
    window.scrollTo?.(0, 0)
    if (shownPath.current === pathname) return // lần đầu (kể cả StrictMode chạy effect 2 lần)
    shownPath.current = pathname
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])

  // T11: link "bỏ qua menu" cho người dùng bàn phím
  const skipToMain = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    mainRef.current?.focus()
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main" onClick={skipToMain}>Bỏ qua, tới nội dung chính</a>
      <Header />
      <StatusBanner />
      <main className="wrap main" id="main" ref={mainRef} tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="wrap footer-in">
          <span>Nhận diện biển báo · Kết quả chỉ mang tính tham khảo, hãy luôn quan sát và chấp hành biển báo thực tế.</span>
        </div>
      </footer>
    </div>
  )
}
