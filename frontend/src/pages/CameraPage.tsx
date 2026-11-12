import { DetectionOverlay } from '../components/DetectionOverlay'
import { ResultsTable } from '../components/ResultsTable'
import { WarningBanner } from '../components/WarningBanner'
import { useCameraPrediction } from '../hooks/useCameraPrediction'
import { useWarningAudio } from '../hooks/useWarningAudio'
import { useHealth } from '../health/context'

export default function CameraPage() {
  const audio = useWarningAudio()
  const { videoRef, status, message, result, processing, start: startCamera, stop } = useCameraPrediction(audio.announce, audio.cancel)
  const { status: backend } = useHealth()
  const active = status === 'starting' || status === 'running'
  const start = () => { void startCamera(); void audio.unlock() }
  return (
    <section>
      <h1>Camera trực tiếp</h1>
      <p className="lead">Đưa biển báo trước webcam để thấy khung nhận diện và nghe cảnh báo.</p>
      <div className="camera-controls card spaced">
        <div className="camera-actions">
          <button className="btn-primary" disabled={active || backend !== 'online'} onClick={start}>Bật camera</button>
          <button className="btn-outline" disabled={!active} onClick={() => stop()}>Dừng camera</button>
          <button className="btn-outline" aria-pressed={audio.enabled} onClick={audio.toggle}>
            {audio.enabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          </button>
          <button className="btn-outline" disabled={!audio.enabled} onClick={() => void audio.test()}>Thử âm thanh</button>
        </div>
        {backend !== 'online' && <p className="server-hint">Đang chờ server sẵn sàng. Bạn có thể thử âm thanh trước.</p>}
        <p role={status === 'error' ? 'alert' : 'status'} className={status === 'error' ? 'upload-error' : 'camera-status'}>{message}</p>
        <p className="hint">{audio.notice}</p>
      </div>
      <div className="row camera-row">
        <div className="card card-upload camera-preview">
          <h2>Webcam trực tiếp</h2>
          <video ref={videoRef} muted playsInline autoPlay aria-label="Hình ảnh webcam trực tiếp" />
          {!active && <p className="hint">Camera đang tắt. Không thu âm từ microphone.</p>}
          <p className="hint">Giữ biển ổn định, đủ sáng. Camera không lật ảnh để giữ đúng hướng biển báo.</p>
        </div>
        <div className="card card-result" aria-labelledby="camera-result-title">
          <h2 id="camera-result-title">Nhận diện mới nhất</h2>
          <p className="hint">Khung nằm trên ảnh vừa nhận diện, cập nhật tự động theo webcam.</p>
          {result ? <>
            <WarningBanner signs={result.prediction.signs} />
            <DetectionOverlay key={result.capturedAt} file={result.file} signs={result.prediction.signs} />
            <p className="hint">Độ trễ: {result.latencyMs} ms{processing ? ' · Đang nhận diện khung tiếp theo…' : ''}</p>
            <ResultsTable signs={result.prediction.signs} />
          </> : <p className="result-message">{active ? 'Đang chờ hình ảnh nhận diện mới…' : 'Bật camera để bắt đầu nhận diện.'}</p>}
        </div>
      </div>
    </section>
  )
}
