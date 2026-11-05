import { useHealth } from '../health/context'
import { RetryIcon, WarningIcon } from './icons'

const BANNERS = {
  loading: {
    title: 'Server đã chạy, đang nạp model YOLO',
    text: 'Lần khởi động đầu có thể mất một lúc. App sẽ tự sẵn sàng, không cần tải lại trang.',
  },
  offline: {
    title: 'Không kết nối được tới server',
    text: 'Kiểm tra backend đã bật chưa. App sẽ tự kết nối lại khi server phản hồi.',
  },
} as const

/** Dải thông báo dưới Header, chỉ hiện khi backend chưa sẵn sàng */
export function StatusBanner() {
  const { status, retry } = useHealth()
  if (status !== 'loading' && status !== 'offline') return null
  const { title, text } = BANNERS[status]

  return (
    <div className="banner" data-status={status} role="alert">
      <div className="wrap banner-in">
        <WarningIcon size={22} />
        <div className="banner-text">
          <div className="banner-title">{title}</div>
          <div className="banner-desc">{text}</div>
        </div>
        {status === 'loading' && (
          <div className="progress" aria-hidden="true">
            <span />
          </div>
        )}
        {status === 'offline' && (
          <button type="button" className="btn-retry" onClick={retry}>
            <RetryIcon size={16} />
            Thử lại
          </button>
        )}
      </div>
    </div>
  )
}
