import { DetectionOverlay } from '../components/DetectionOverlay'
import { ImageUpload } from '../components/ImageUpload'
import { ResultsTable } from '../components/ResultsTable'
import { WarningBanner } from '../components/WarningBanner'
import { useHealth } from '../health/context'
import { useRecordHistory } from '../history/useHistory'
import { usePrediction } from '../hooks/usePrediction'

const SERVER_HINT = {
  checking: 'Đang kết nối tới hệ thống…',
  online: '',
  loading: 'Hệ thống đang khởi động, chưa thể nhận diện. Bạn vẫn có thể chọn ảnh trước.',
  offline: 'Chưa kết nối được máy chủ nên chưa thể nhận diện. Bạn vẫn có thể chọn và xem trước ảnh.',
} as const

export default function DetectPage() {
  const { file, state, selectFile, run } = usePrediction()
  const { status } = useHealth()
  const hint = SERVER_HINT[status]
  const loading = state.status === 'loading'
  const canPredict = !!file && status === 'online' && !loading
  useRecordHistory(file, state.status === 'success' ? state.result : null) // T10: lưu lịch sử

  return (
    <section>
      <h1>Nhận diện biển báo từ ảnh</h1>
      <p className="lead">Tải ảnh đường phố lên, hệ thống phát hiện và phân loại biển báo trong ảnh.</p>

      <div className="row">
        <div className="card card-upload">
          <h2>Ảnh đầu vào</h2>
          <ImageUpload file={file} onFileChange={selectFile} />
          {hint && <p className="server-hint">{hint}</p>}
          <button
            type="button"
            className="btn-primary predict-button"
            disabled={!canPredict}
            onClick={() => void run(status === 'online')}
          >
            {loading ? 'Đang nhận diện…' : state.status === 'error' ? 'Thử nhận diện lại' : 'Nhận diện'}
          </button>
        </div>

        <div className="card card-result" data-state={state.status} aria-labelledby="result-heading" aria-busy={loading}>
          <h2 id="result-heading">Kết quả</h2>
          <div role="status" aria-live="polite" aria-atomic="true">
            {state.status === 'idle' && (
              <p className="result-message">{file
                ? `Đã chọn "${file.name}". Bấm Nhận diện để bắt đầu.`
                : 'Chọn một ảnh để bắt đầu nhận diện biển báo.'}</p>
            )}
            {loading && <p className="result-message">Đang xử lý ảnh, vui lòng chờ…</p>}
            {state.status === 'success' && (
              <p className="result-message success-message">
                {state.result.total_signs === 0
                  ? 'Không phát hiện biển báo trong ảnh.'
                  : `Nhận diện thành công: ${state.result.total_signs} biển báo.`}
              </p>
            )}
          </div>
          {loading && (
            <div className="prediction-skeleton" aria-hidden="true">
              <div className="sk sk-image" />
              <div className="sk sk-line" />
              <div className="sk sk-line" />
            </div>
          )}
          {state.status === 'error' && <p className="upload-error" role="alert">{state.message}</p>}
          {state.status === 'success' && (
            <>
              <WarningBanner signs={state.result.signs} />
              {file && <DetectionOverlay file={file} signs={state.result.signs} />}
              <p className="hint">Thời gian xử lý: {state.result.inference_time_ms.toLocaleString('vi-VN')} ms</p>
              <ResultsTable signs={state.result.signs} />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
