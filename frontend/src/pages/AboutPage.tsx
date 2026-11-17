import { Link } from 'react-router'
import type { WarningLevel } from '../api/types'
import { LEVEL_INFO } from '../utils/detection'

/** Trang giới thiệu cho người dùng phổ thông: web làm gì, cách dùng, ý nghĩa cảnh báo, lưu ý và quyền riêng tư */
const STEPS = [
  { title: 'Chọn ảnh', text: 'Mở trang Nhận diện ảnh, chọn hoặc kéo thả một ảnh JPG/PNG (tối đa 10 MB).' },
  { title: 'Bấm Nhận diện', text: 'Sau vài giây, các biển báo tìm thấy được đóng khung ngay trên ảnh.' },
  { title: 'Xem kết quả', text: 'Đọc tên biển, lời khuyên và mức cảnh báo. Kết quả tự lưu vào Lịch sử để bạn xem lại.' },
]

const LEVELS: { level: WarningLevel; color: string; meaning: string; examples: string }[] = [
  {
    level: 0,
    color: 'xanh',
    meaning: 'Biển cung cấp thông tin. Bạn không cần thay đổi cách lái.',
    examples: 'Nơi đỗ xe, Cửa hàng xăng dầu',
  },
  {
    level: 1,
    color: 'cam',
    meaning: 'Cần để ý, chuẩn bị giảm tốc độ hoặc nhường đường.',
    examples: 'Tốc độ tối đa cho phép, Đi chậm',
  },
  {
    level: 2,
    color: 'đỏ',
    meaning: 'Phải chấp hành ngay để an toàn và đúng luật.',
    examples: 'Cấm đi ngược chiều, Dừng lại',
  },
]

const GROUPS = [
  { code: 'P', name: 'Biển cấm', count: 55, text: 'Những điều không được làm, như cấm rẽ, cấm đỗ xe.' },
  { code: 'W', name: 'Biển báo nguy hiểm', count: 55, text: 'Báo trước nguy hiểm phía trước, như đường cong, trẻ em qua đường.' },
  { code: 'I', name: 'Biển chỉ dẫn', count: 42, text: 'Thông tin hữu ích, như nơi đỗ xe, cây xăng.' },
  { code: 'R', name: 'Biển hiệu lệnh', count: 21, text: 'Bắt buộc làm theo, như hướng phải đi, dừng lại.' },
  { code: 'S', name: 'Biển phụ', count: 12, text: 'Đặt dưới biển chính để nói rõ thêm ý nghĩa.' },
  { code: 'DP', name: 'Biển hết hiệu lực', count: 2, text: 'Báo hết đoạn đường áp dụng một lệnh cấm.' },
]

export default function AboutPage() {
  return (
    <section className="about" aria-labelledby="about-title">
      <h1 id="about-title">Giới thiệu</h1>
      <p className="lead">
        Chụp hoặc tải lên ảnh đường phố, trang web sẽ tìm các biển báo giao thông Việt Nam trong ảnh và cho biết tên,
        ý nghĩa, mức độ cần chú ý của từng biển. Bạn cũng có thể bật camera để được nhắc bằng giọng nói.
      </p>

      <section className="card spaced" aria-labelledby="about-howto">
        <h2 id="about-howto">Cách dùng</h2>
        <ol className="about-steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <strong>{s.title}</strong>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="about-text">
          Muốn nhận diện liên tục? Dùng trang Camera: trang sẽ đọc cảnh báo khi thấy biển báo mới.
        </p>
        <nav className="about-links" aria-label="Bắt đầu sử dụng">
          <Link className="btn-primary" to="/">Nhận diện ảnh</Link>
          <Link className="btn-outline" to="/camera">Dùng camera</Link>
          <Link className="btn-outline" to="/history">Xem lịch sử</Link>
        </nav>
      </section>

      <section className="card spaced" aria-labelledby="about-levels">
        <h2 id="about-levels">3 mức cảnh báo</h2>
        <ul className="level-cards">
          {LEVELS.map((l) => (
            <li key={l.level} className="level-card" data-level={l.level}>
              <div className="level-card-head">
                <span className={`level level-${l.level}`}>{LEVEL_INFO[l.level].name}</span>
                <span className="hint">Màu {l.color}</span>
              </div>
              <p>{l.meaning}</p>
              <p className="hint">Ví dụ: {l.examples}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="card spaced" aria-labelledby="about-signs">
        <h2 id="about-signs">Biển báo được hỗ trợ</h2>
        <p className="about-text">Trang nhận diện được 187 loại biển báo đường bộ Việt Nam, chia thành 6 nhóm:</p>
        <ul className="sign-groups">
          {GROUPS.map((g) => (
            <li key={g.code}>
              <span className="sign-group-code mono" aria-hidden="true">{g.code}</span>
              <span className="sign-group-body">
                <span className="sign-group-name">{g.name}</span>
                <span className="sign-group-count">{g.count} loại</span>
                <span className="sign-group-text">{g.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="hint about-note">Theo quy chuẩn báo hiệu đường bộ QCVN 41:2019/BGTVT.</p>
      </section>

      <section className="card spaced" aria-labelledby="about-notes">
        <h2 id="about-notes">Lưu ý khi sử dụng</h2>
        <ul className="about-list">
          <li>
            Kết quả chỉ mang tính tham khảo, không thay thế việc tự quan sát và chấp hành biển báo, luật giao thông khi lái xe.
          </li>
          <li>Ảnh mờ, thiếu sáng, ngược sáng, biển quá nhỏ hoặc bị che khuất có thể bị nhận sai hoặc bỏ sót.</li>
          <li>Không thao tác với điện thoại khi đang lái xe. Nếu dùng camera trên xe, hãy gắn thiết bị cố định.</li>
        </ul>
        <h3 className="about-h3">Mẹo để ảnh rõ</h3>
        <ul className="about-list">
          <li>Chụp gần để biển chiếm phần lớn trong khung hình.</li>
          <li>Giữ máy chắc tay, chụp nơi đủ sáng, tránh chụp ngược sáng.</li>
          <li>Chụp thẳng mặt biển, không để cây cối hay xe cộ che mất.</li>
        </ul>
      </section>

      <section className="card spaced" aria-labelledby="about-privacy">
        <h2 id="about-privacy">Quyền riêng tư</h2>
        <ul className="about-list">
          <li>
            Ảnh bạn chọn và hình từ camera được gửi tới máy chủ chỉ để nhận diện. Máy chủ xử lý xong thì trả kết quả, không lưu
            ảnh lại.
          </li>
          <li>
            Lịch sử nhận diện (ảnh thu nhỏ và kết quả) chỉ lưu trên trình duyệt này, không gửi đi đâu và không đồng bộ sang
            thiết bị khác. Bạn có thể xoá từng mục hoặc xoá tất cả ở trang <Link to="/history">Lịch sử</Link>.
          </li>
          <li>Hình từ camera không được lưu vào lịch sử. Trang Camera không thu âm từ micro.</li>
          <li>
            Nếu trình duyệt không có sẵn giọng đọc tiếng Việt, nội dung cảnh báo (không kèm ảnh) được gửi tới máy chủ để tạo
            giọng đọc.
          </li>
        </ul>
      </section>
    </section>
  )
}
