import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { DetectionOverlay } from '../components/DetectionOverlay'
import { ResultsTable } from '../components/ResultsTable'
import { WarningBanner } from '../components/WarningBanner'
import { HISTORY_LIMIT, type HistoryRecord } from '../history/record'
import { useHistory } from '../history/useHistory'
import { LEVEL_INFO } from '../utils/detection'
import { formatBytes } from '../utils/validateImage'

const formatTime = (ms: number) =>
  new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })

/** Ảnh nhỏ trong danh sách: object URL riêng, giải phóng khi mục biến mất */
function Thumb({ record }: { record: HistoryRecord }) {
  const [url, setUrl] = useState<string | null>(null)
  const blob = record.image?.blob
  useEffect(() => {
    if (!blob) return
    const next = URL.createObjectURL(blob)
    // oxlint-disable-next-line react/set-state-in-effect
    setUrl(next)
    return () => {
      URL.revokeObjectURL(next)
      setUrl(null)
    }
  }, [blob])
  return url
    ? <img className="history-thumb" src={url} alt="" />
    : <span className="history-thumb history-thumb-empty" aria-hidden="true">Không ảnh</span>
}

function Summary({ record }: { record: HistoryRecord }) {
  if (record.highestLevel === null) return <span className="hint">Không phát hiện biển</span>
  return (
    <span className="history-summary">
      <span>{record.totalSigns} biển</span>
      <span className={`level level-${record.highestLevel}`}>{LEVEL_INFO[record.highestLevel].name}</span>
    </span>
  )
}

/** Xem lại một lần nhận diện: dùng lại bbox (T7) + banner/bảng (T8) */
function HistoryDetail({ record }: { record: HistoryRecord }) {
  // DetectionOverlay nhận File; tạo một lần cho mỗi bản ghi để không nạp lại ảnh mỗi lần render
  const file = useMemo(
    () => (record.image ? new File([record.image.blob], record.fileName, { type: record.image.blob.type || 'image/jpeg' }) : null),
    [record],
  )
  return (
    <>
      <p className="hint">
        <strong className="history-detail-name">{record.fileName}</strong>
        {' · '}{formatTime(record.createdAt)}
        {record.fileSize > 0 && <> · {formatBytes(record.fileSize)}</>}
        {record.inferenceMs > 0 && <> · xử lý {record.inferenceMs.toLocaleString('vi-VN')} ms</>}
      </p>
      <WarningBanner signs={record.signs} />
      {file
        ? <DetectionOverlay key={record.id} file={file} signs={record.signs} />
        : <p className="hint">Không lưu được ảnh cho lần nhận diện này; chỉ còn bảng kết quả.</p>}
      <ResultsTable signs={record.signs} />
    </>
  )
}

export default function HistoryPage() {
  const history = useHistory()
  const [params, setParams] = useSearchParams()
  const [confirming, setConfirming] = useState(false)
  const [announce, setAnnounce] = useState('') // T11: thông báo cho trình đọc màn hình sau khi xoá
  const listRef = useRef<HTMLUListElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const clearButtonRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  /** Nơi đưa focus tới sau khi danh sách đổi (nút vừa bấm đã biến mất) */
  const pendingFocus = useRef<{ deleted: string | null; next: string | null } | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const restoreClearFocus = useRef(false)
  const { items } = history
  const requested = params.get('id')
  // Mặc định mở lần mới nhất; ?id= giữ lựa chọn khi tải lại trang
  const selected = requested ? items.find((r) => r.id === requested) ?? null : items[0] ?? null
  const missing = !!requested && history.status === 'ready' && !selected

  const select = (id: string) => setParams({ id }, { replace: true })
  // T11: sau khi xoá, focus sang mục kế tiếp (hoặc mục trước / tiêu đề danh sách) thay vì rơi về đầu trang
  useEffect(() => {
    const target = pendingFocus.current
    if (!target || history.status !== 'ready') return
    pendingFocus.current = null
    const button = (id: string, action: string) =>
      [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-record-id]') ?? [])]
        .find((el) => el.dataset.recordId === id && el.dataset.action === action) ?? null
    const stillThere = target.deleted ? button(target.deleted, 'delete') : null
    const next = target.next ? button(target.next, 'select') : null
    ;(stillThere ?? next ?? headingRef.current)?.focus()
  }, [focusRequest, items, history.status])

  useEffect(() => {
    if (confirming) cancelRef.current?.focus()
    else if (restoreClearFocus.current) clearButtonRef.current?.focus()
    restoreClearFocus.current = false
  }, [confirming])

  const remove = async (record: HistoryRecord) => {
    const index = items.findIndex((r) => r.id === record.id)
    const neighbour = items[index + 1] ?? items[index - 1] ?? null
    setAnnounce('')
    await history.remove(record.id)
    // Đặt đích focus SAU khi xoá xong (lần tải lại do tab khác báo có thể tới giữa chừng)
    pendingFocus.current = { deleted: record.id, next: neighbour?.id ?? null }
    setFocusRequest((n) => n + 1)
    setAnnounce(`Đã xoá ${record.fileName}.`)
    if (record.id === requested) setParams({}, { replace: true })
  }
  const cancelConfirm = () => {
    restoreClearFocus.current = true
    setConfirming(false)
  }
  const onConfirmKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') cancelConfirm()
  }
  const clearAll = async () => {
    setConfirming(false)
    setAnnounce('')
    await history.clear()
    pendingFocus.current = { deleted: null, next: null }
    setFocusRequest((n) => n + 1)
    setAnnounce('Đã xoá toàn bộ lịch sử.')
    setParams({}, { replace: true })
  }

  return (
    <section>
      <h1>Lịch sử nhận diện</h1>
      <p className="lead">
        Các lần nhận diện ảnh thành công được lưu trên trình duyệt này (tối đa {HISTORY_LIMIT} lần gần nhất).
      </p>

      <p className="visually-hidden" role="status" aria-live="polite">{history.error ? '' : announce}</p>

      {/* Chưa có mục nào: chỉ một khung trạng thái ở giữa thay vì hai khung trống */}
      {items.length === 0 ? (
        <div className="card spaced history-empty" aria-labelledby="history-list-heading">
          <h2 id="history-list-heading" ref={headingRef} tabIndex={-1}>
            {history.status === 'ready' ? 'Chưa có lịch sử nhận diện' : 'Lịch sử đã lưu'}
          </h2>
          {history.error && <p className="upload-error" role="alert">{history.error}</p>}
          {history.status === 'loading' && <p className="result-message" role="status">Đang tải lịch sử…</p>}
          {history.status === 'unsupported' && <p className="upload-error" role="alert">{history.message}</p>}
          {history.status === 'error' && (
            <div className="history-load-error">
              <p className="upload-error" role="alert">{history.message}</p>
              <button type="button" className="btn-outline" onClick={() => void history.retry()}>Thử lại</button>
            </div>
          )}
          {history.status === 'ready' && <>
            <p className="result-message">Ảnh bạn nhận diện sẽ được lưu tại đây để xem lại.</p>
            <Link className="btn-primary" to="/">Nhận diện một ảnh</Link>
          </>}
        </div>
      ) : (
        <div className="row">
          <div className="card history-list-card" aria-labelledby="history-list-heading">
            <div className="history-head">
              <h2 id="history-list-heading" ref={headingRef} tabIndex={-1}>Đã lưu ({items.length})</h2>
              {!confirming && (
                <button ref={clearButtonRef} type="button" className="btn-ghost" onClick={() => setConfirming(true)}>Xoá tất cả</button>
              )}
            </div>
            {confirming && (
              <div
                className="history-confirm"
                role="group"
                aria-label="Xác nhận xoá tất cả"
                aria-describedby="history-confirm-text"
                onKeyDown={onConfirmKey}
              >
                <span id="history-confirm-text">Xoá toàn bộ {items.length} mục lịch sử? Không thể hoàn tác.</span>
                <button type="button" className="btn-danger" onClick={() => void clearAll()}>Xoá hết</button>
                <button ref={cancelRef} type="button" className="btn-ghost" onClick={cancelConfirm}>Huỷ</button>
              </div>
            )}
            {history.error && <p className="upload-error" role="alert">{history.error}</p>}
            {history.status === 'loading' && <p className="result-message" role="status">Đang tải lịch sử…</p>}
            <ul ref={listRef} className="history-list" aria-label="Danh sách lịch sử nhận diện">
              {items.map((record) => (
                <li key={record.id} className={record.id === selected?.id ? 'selected' : undefined}>
                  <button
                    type="button"
                    className="history-item"
                    data-record-id={record.id}
                    data-action="select"
                    aria-current={record.id === selected?.id ? 'true' : undefined}
                    onClick={() => select(record.id)}
                  >
                    <Thumb record={record} />
                    <span className="history-meta">
                      <span className="history-name" title={record.fileName}>{record.fileName}</span>
                      <span className="hint">{formatTime(record.createdAt)}</span>
                      <Summary record={record} />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost history-delete"
                    data-record-id={record.id}
                    data-action="delete"
                    aria-label={`Xoá ${record.fileName} lúc ${formatTime(record.createdAt)}`}
                    onClick={() => void remove(record)}
                  >
                    Xoá
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="card card-result" aria-labelledby="history-detail-heading">
            <h2 id="history-detail-heading">Kết quả đã lưu</h2>
            {missing && <p className="result-message">Mục này không còn trong lịch sử.</p>}
            {selected
              ? <HistoryDetail record={selected} />
              : !missing && <p className="result-message">Chọn một mục để xem lại kết quả.</p>}
          </div>
        </div>
      )}
    </section>
  )
}
