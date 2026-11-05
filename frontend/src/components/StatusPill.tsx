import { useEffect, useId, useRef, useState } from 'react'
import { useHealth, type BackendStatus } from '../health/context'
import { ChevronDownIcon } from './icons'

const STATUS_LABEL: Record<BackendStatus, { label: string; sub: string }> = {
  checking: { label: 'Đang kiểm tra…', sub: '' },
  online: { label: 'Server hoạt động', sub: '· model sẵn sàng' },
  loading: { label: 'Đang nạp model', sub: '· vui lòng chờ' },
  offline: { label: 'Mất kết nối', sub: '' },
}

/** Nút trạng thái backend trên Header, bấm để xem chi tiết /health */
export function StatusPill() {
  const { status, health, detail, lastChecked, retry } = useHealth()
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const popoverId = useId()
  const { label, sub } = STATUS_LABEL[status]

  // Bấm ra ngoài (kể cả bấm menu chuyển trang) hoặc nhấn Esc thì đóng popover
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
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
        type="button"
        className="pill"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Trạng thái server: ${label}. Bấm để xem chi tiết`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="dot" />
        <span className="pill-label">{label}</span>
        {sub && <span className="pill-sub">{sub}</span>}
        <ChevronDownIcon size={16} className="chev" />
      </button>

      <div className="popover" id={popoverId} hidden={!open}>
        <div className="popover-title">Trạng thái backend</div>
        <dl className="kv">
          <dt>Endpoint</dt>
          <dd className="mono">GET /health</dd>
          <dt>Phản hồi</dt>
          <dd className="mono">{detail}</dd>
          <dt>model_loaded</dt>
          <dd className="mono">{health ? String(health.model_loaded) : '—'}</dd>
          <dt>Lần kiểm tra</dt>
          <dd>{lastChecked ? lastChecked.toLocaleTimeString('vi-VN') : 'đang gửi yêu cầu'}</dd>
        </dl>
        <p className="hint">
          App tự gọi lại /health định kỳ, nên trạng thái tự cập nhật khi backend tắt hoặc bật lại.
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
      </div>
    </div>
  )
}
