import { useHealth } from '../health/context'
import { RetryIcon, WarningIcon } from './icons'

const BANNERS = {
  loading: {
    title: 'Hệ thống đang khởi động',
    text: 'Việc này có thể mất một lúc. Trang sẽ tự sẵn sàng, bạn không cần tải lại.',
  },
  offline: {
    title: 'Không kết nối được máy chủ',
    text: 'Vui lòng kiểm tra kết nối mạng hoặc thử lại sau. Trang sẽ tự kết nối lại khi máy chủ phản hồi.',
  },
} as const

/** Dải thông báo dưới Header, chỉ hiện khi máy chủ chưa sẵn sàng */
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
