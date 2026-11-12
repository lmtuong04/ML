import type { Sign } from '../api/types'
import { combineAdvice, highestLevel, LEVEL_INFO, sortByLevel, toLevel } from '../utils/detection'
import { WarningIcon } from './icons'

interface Props {
  signs: readonly Sign[]
}

/** T8: banner theo mức cảnh báo cao nhất. 0 Thông tin (xanh) · 1 Chú ý (cam) · 2 Nguy hiểm (đỏ) */
export function WarningBanner({ signs }: Props) {
  const top = highestLevel(signs)

  if (top === null) {
    return (
      <div className="alert-banner" data-level="none">
        <WarningIcon size={20} />
        <div className="alert-text">
          <div className="alert-title">Không phát hiện biển báo</div>
          <div className="alert-desc">
            Hệ thống không tìm thấy biển báo nào trong ảnh. Hãy thử ảnh rõ nét hơn hoặc chụp gần biển báo hơn.
          </div>
        </div>
      </div>
    )
  }

  const { name } = LEVEL_INFO[top]
  const worst = sortByLevel(signs).filter((s) => toLevel(s.level) === top)
  const advice = combineAdvice(signs)
  const counts = ([2, 1, 0] as const)
    .map((level) => ({ level, n: signs.filter((s) => toLevel(s.level) === level).length }))
    .filter(({ n }) => n > 0)
    .map(({ level, n }) => `${n} ${LEVEL_INFO[level].name}`)
    .join(' · ')

  return (
    <div className="alert-banner" data-level={top} role={top > 0 ? 'alert' : undefined}>
      <WarningIcon size={20} />
      <div className="alert-text">
        <div className="alert-title">
          {top === 0 ? 'Thông tin' : `Cảnh báo: ${name}`}
        </div>
        <ul className="alert-list">
          {worst.map((s) => (
            <li key={s.sign_id}>
              <strong>{s.code}</strong> {s.warning}
            </li>
          ))}
        </ul>
        {advice && <div className="alert-advice"><strong>Lời khuyên:</strong> {advice}</div>}
        <div className="alert-desc">
          {signs.length} biển báo · {counts}
        </div>
      </div>
    </div>
  )
}
