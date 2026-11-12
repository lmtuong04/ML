import type { Sign } from '../api/types'
import { formatPercent, LEVEL_INFO, sortByLevel, toLevel } from '../utils/detection'

interface Props {
  signs: readonly Sign[]
}

/** T8: bảng biển báo đã nhận diện, mức cao nhất xếp trên cùng. # khớp nhãn trên khung ảnh (T7). */
export function ResultsTable({ signs }: Props) {
  if (signs.length === 0) {
    return <p className="hint results-empty">Bảng kết quả trống: không có biển báo nào để hiển thị.</p>
  }

  return (
    <div className="table-box">
      <table className="results-table">
        <caption className="visually-hidden">Danh sách biển báo đã nhận diện</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Biển báo</th>
            <th scope="col">Mức cảnh báo</th>
            <th scope="col">Độ tin cậy</th>
          </tr>
        </thead>
        <tbody>
          {sortByLevel(signs).map((sign) => {
            const level = toLevel(sign.level)
            return (
              <tr key={sign.sign_id} data-level={level}>
                <td className="mono">{sign.sign_id}</td>
                <td>
                  <div className="sign-code">{sign.code}</div>
                  <div className="sign-name">{sign.name}</div>
                  <div className="sign-warning">{sign.warning}</div>
                  {sign.advice && <div className="sign-advice">Lời khuyên: {sign.advice}</div>}
                </td>
                <td>
                  <span className={`level level-${level}`}>{sign.level_name || LEVEL_INFO[level].name}</span>
                </td>
                <td>
                  <div>{formatPercent(sign.confidence)}</div>
                  {typeof sign.det_confidence === 'number' && (
                    <div className="hint">Phát hiện: {formatPercent(sign.det_confidence)}</div>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
