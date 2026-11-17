import { useEffect, useMemo, useState } from 'react'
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
  const { items } = history
  const requested = params.get('id')
  // Mặc định mở lần mới nhất; ?id= giữ lựa chọn khi tải lại trang
  const selected = requested ? items.find((r) => r.id === requested) ?? null : items[0] ?? null
  const missing = !!requested && history.status === 'ready' && !selected

  const select = (id: string) => setParams({ id }, { replace: true })
  const remove = async (id: string) => {
    await history.remove(id)
    if (id === requested) setParams({}, { replace: true })
  }
  const clearAll = async () => {
    setConfirming(false)
    await history.clear()
    setParams({}, { replace: true })
  }

  return (
    <section>
      <h1>Lịch sử nhận diện</h1>
      <p className="lead">
        Các lần nhận diện ảnh thành công được lưu trên trình duyệt này (tối đa {HISTORY_LIMIT} lần gần nhất).
      </p>

      <div className="row">
        <div className="card history-list-card" aria-labelledby="history-list-heading">
          <div className="history-head">
            <h2 id="history-list-heading">Đã lưu{history.status === 'ready' ? ` (${items.length})` : ''}</h2>
            {items.length > 0 && !confirming && (
              <button type="button" className="btn-ghost" onClick={() => setConfirming(true)}>Xoá tất cả</button>
            )}
          </div>
          {confirming && (
            <div className="history-confirm" role="group" aria-label="Xác nhận xoá tất cả">
              <span>Xoá toàn bộ {items.length} mục lịch sử?</span>
              <button type="button" className="btn-danger" onClick={() => void clearAll()}>Xoá hết</button>
              <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>Huỷ</button>
            </div>
          )}
          {history.error && <p className="upload-error" role="alert">{history.error}</p>}

          {history.status === 'loading' && <p className="result-message" role="status">Đang tải lịch sử…</p>}
          {history.status === 'unsupported' && <p className="upload-error" role="alert">{history.message}</p>}
          {history.status === 'error' && (
            <div className="history-load-error">
              <p className="upload-error" role="alert">{history.message}</p>
              <button type="button" className="btn-outline" onClick={() => void history.retry()}>Thử lại</button>
            </div>
          )}
          {history.status === 'ready' && items.length === 0 && (
            <p className="result-message">
              Chưa có lịch sử. <Link to="/">Nhận diện một ảnh</Link> để kết quả được lưu tại đây.
            </p>
          )}
          {items.length > 0 && (
            <ul className="history-list" aria-label="Danh sách lịch sử nhận diện">
              {items.map((record) => (
                <li key={record.id} className={record.id === selected?.id ? 'selected' : undefined}>
                  <button
                    type="button"
                    className="history-item"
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
                    aria-label={`Xoá ${record.fileName} lúc ${formatTime(record.createdAt)}`}
                    onClick={() => void remove(record.id)}
                  >
                    Xoá
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card card-result" aria-labelledby="history-detail-heading">
          <h2 id="history-detail-heading">Kết quả đã lưu</h2>
          {missing && <p className="result-message">Mục này không còn trong lịch sử.</p>}
          {selected
            ? <HistoryDetail record={selected} />
            : !missing && <p className="result-message">Chọn một mục để xem lại kết quả.</p>}
        </div>
      </div>
    </section>
  )
}
