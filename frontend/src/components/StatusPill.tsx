import { useEffect, useId, useRef, useState } from 'react'
import { useHealth, type BackendStatus } from '../health/context'
import { ChevronDownIcon } from './icons'

const STATUS_LABEL: Record<BackendStatus, { label: string; sub: string; text: string }> = {
  checking: { label: 'Đang kết nối…', sub: '', text: 'Đang kiểm tra kết nối tới máy chủ nhận diện.' },
  online: { label: 'Hệ thống sẵn sàng', sub: '', text: 'Bạn có thể nhận diện ảnh và dùng camera.' },
  loading: {
    label: 'Đang khởi động',
    sub: '· vui lòng chờ',
    text: 'Hệ thống đang khởi động, việc này có thể mất một lúc. Trang sẽ tự sẵn sàng.',
  },
  offline: {
    label: 'Không kết nối được máy chủ',
    sub: '',
    text: 'Chưa thể nhận diện lúc này. Vui lòng kiểm tra kết nối mạng hoặc thử lại sau.',
  },
}

/** Nút trạng thái hệ thống trên Header, bấm để xem chi tiết (chi tiết kỹ thuật nằm trong phần mở rộng) */
export function StatusPill() {
  const { status, health, detail, lastChecked, retry } = useHealth()
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverId = useId()
  const { label, sub, text } = STATUS_LABEL[status]

  // Bấm ra ngoài (kể cả bấm menu chuyển trang) hoặc nhấn Esc thì đóng popover
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      // T11: focus đang ở trong popover thì trả về nút, không để rơi mất focus
      if (boxRef.current?.contains(document.activeElement)) buttonRef.current?.focus()
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="status" ref={boxRef} data-status={status}>
      <button
        ref={buttonRef}
        type="button"
        className="pill"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Trạng thái hệ thống: ${label}. Bấm để xem chi tiết`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dot" aria-hidden="true" />
        <span className="pill-label">{label}</span>
        {sub && <span className="pill-sub">{sub}</span>}
        <ChevronDownIcon size={16} className="chev" />
      </button>

      <div className="popover" id={popoverId} hidden={!open}>
        <div className="popover-title">{label}</div>
        <p className="popover-text">{text}</p>
        <p className="hint">
          {lastChecked ? `Kiểm tra lần cuối lúc ${lastChecked.toLocaleTimeString('vi-VN')}.` : 'Đang kiểm tra…'} Trạng thái tự cập nhật.
        </p>
        <button
          type="button"
          className="btn-outline"
          onClick={() => {
            setOpen(false)
            retry()
          }}
        >
          Kiểm tra lại ngay
        </button>
        <details className="popover-details">
          <summary>Chi tiết kỹ thuật</summary>
          <dl className="kv">
            <dt>Endpoint</dt>
            <dd className="mono">GET /health</dd>
            <dt>Phản hồi</dt>
            <dd className="mono">{detail}</dd>
            <dt>model_loaded</dt>
            <dd className="mono">{health ? String(health.model_loaded) : '—'}</dd>
          </dl>
        </details>
      </div>
    </div>
  )
}
