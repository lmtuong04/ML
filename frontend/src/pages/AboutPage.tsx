import { Fragment } from 'react'
import { ArrowRightIcon } from '../components/icons'

const STEPS = [
  { small: 'Bước 1', title: 'Ảnh đầu vào', model: false },
  { small: 'Bước 2 · YOLO #1', title: 'Phát hiện biển báo', model: true },
  { small: 'Bước 3 · YOLO #2', title: 'Phân loại chi tiết', model: true },
  { small: 'Bước 4', title: 'Gán mức cảnh báo', model: false },
]

// Khớp WarningLevel trong api/types.ts (0 = Thông tin, 1 = Chú ý, 2 = Nguy hiểm)
const LEVELS = [
  { level: 0, name: 'Thông tin', group: 'Phần lớn biển chỉ dẫn (I), biển phụ (S, DP). VD: I.407a Đường một chiều', action: 'Tham khảo, không cần thay đổi cách lái' },
  { level: 1, name: 'Chú ý', group: 'Phần lớn biển báo nguy hiểm (W), nhiều biển hiệu lệnh (R). VD: I.423 Người đi bộ sang ngang, P.131a Cấm đỗ xe', action: 'Quan sát, chuẩn bị giảm tốc / nhường đường' },
  { level: 2, name: 'Nguy hiểm', group: 'Nhiều biển cấm (P) và một số biển W nguy hiểm cao. VD: P.102 Cấm đi ngược chiều', action: 'Tuân thủ ngay, không được vi phạm' },
]

export default function AboutPage() {
  return (
    <section>
      <div className="title-row">
        <h1>Giới thiệu</h1>
        <span className="badge">Trang tạm</span>
      </div>
      <p className="lead">Cách hệ thống xử lý một ảnh và ý nghĩa các mức cảnh báo.</p>

      <div className="card spaced">
        <h2>Pipeline</h2>
        <div className="steps">
          {STEPS.map((s, i) => (
            <Fragment key={s.title}>
              {i > 0 && <ArrowRightIcon className="step-arrow" />}
              <div className={`step${s.model ? ' model' : ''}`}>
                <small>{s.small}</small>
                <div>{s.title}</div>
              </div>
            </Fragment>
          ))}
        </div>
      </div>

      <div className="card spaced">
        <h2>Bảng mức cảnh báo</h2>
        <div className="table-box">
          <table>
            <thead>
              <tr>
                <th>Mức</th>
                <th>Nhóm biển</th>
                <th>Gợi ý cho người lái</th>
              </tr>
            </thead>
            <tbody>
              {LEVELS.map((l) => (
                <tr key={l.level}>
                  <td>
                    <span className={`level level-${l.level}`}>{l.name}</span>
                  </td>
                  <td>{l.group}</td>
                  <td>{l.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Mức được gán riêng cho từng mã biển trong backend (sign_info_vn.py), không cố định theo nhóm.</p>
      </div>
    </section>
  )
}
