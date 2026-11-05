import { useState } from 'react'
import { ImageUpload } from '../components/ImageUpload'
import { useHealth } from '../health/context'

const SERVER_HINT = {
  checking: 'Đang kết nối tới server…',
  online: '',
  loading: 'Server đang nạp model, chưa thể nhận diện. Bạn vẫn có thể chọn ảnh trước.',
  offline: 'Mất kết nối server: chưa thể gửi ảnh đi nhận diện. Bạn vẫn có thể chọn và xem trước ảnh.',
} as const

export default function DetectPage() {
  const [file, setFile] = useState<File | null>(null)
  const { status } = useHealth()
  const hint = SERVER_HINT[status]

  return (
    <section>
      <h1>Nhận diện biển báo từ ảnh</h1>
      <p className="lead">Tải ảnh đường phố lên, hệ thống phát hiện và phân loại biển báo trong ảnh.</p>

      <div className="row">
        <div className="card card-upload">
          <h2>Ảnh đầu vào</h2>
          <ImageUpload file={file} onFileChange={setFile} />
          {hint && <p className="server-hint">{hint}</p>}
        </div>

        <div className="card card-result">
          <h2>Kết quả</h2>
          <div className="sk sk-image" />
          <div className="sk sk-line" style={{ width: '80%' }} />
          <div className="sk sk-line" style={{ width: '62%' }} />
          <div className="sk sk-line" style={{ width: '70%' }} />
          <p className="hint">
            {file
              ? `Đã chọn "${file.name}". Phần gửi ảnh và hiển thị kết quả sẽ làm ở task sau.`
              : 'Khung giữ chỗ — phần kết quả làm ở task sau.'}
          </p>
        </div>
      </div>
    </section>
  )
}
