import { CameraIcon } from '../components/icons'

export default function CameraPage() {
  return (
    <section>
      <h1>Camera trực tiếp</h1>
      <p className="lead">Nhận diện biển báo theo thời gian thực từ webcam.</p>
      <div className="placeholder">
        <span className="icon-circle">
          <CameraIcon size={26} />
        </span>
        <span className="badge">Trang tạm</span>
        <div>Nội dung trang Camera sẽ làm ở task sau.</div>
      </div>
    </section>
  )
}
