import type { Sign, WarningLevel } from '../api/types'

/** Tên + tông màu của từng mức cảnh báo (khớp LEVEL_NAMES/LEVEL_COLORS ở backend/src/sign_info_vn.py) */
export const LEVEL_INFO: Record<WarningLevel, { name: string; tone: 'ok' | 'warn' | 'err' }> = {
  0: { name: 'Thông tin', tone: 'ok' }, // xanh
  1: { name: 'Chú ý', tone: 'warn' }, // cam
  2: { name: 'Nguy hiểm', tone: 'err' }, // đỏ
}

/** Ép giá trị lạ về khoảng 0..2 để không vỡ giao diện khi backend trả level ngoài dự kiến */
export function toLevel(level: unknown): WarningLevel {
  const n = Number(level)
  if (!Number.isFinite(n) || n <= 0) return 0
  return n >= 2 ? 2 : 1
}

/** Mức cao nhất trong danh sách biển; null khi không có biển nào */
export function highestLevel(signs: readonly Sign[]): WarningLevel | null {
  if (signs.length === 0) return null
  return signs.reduce<WarningLevel>((max, s) => Math.max(max, toLevel(s.level)) as WarningLevel, 0)
}

/** Nguy hiểm lên trước; cùng mức thì giữ thứ tự sign_id của backend */
export function sortByLevel(signs: readonly Sign[]): Sign[] {
  return [...signs].sort((a, b) => toLevel(b.level) - toLevel(a.level) || a.sign_id - b.sign_id)
}

/** 0.9984 -> "99.8%" (cùng định dạng với T6) */
export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export interface PercentBox {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Đổi bbox [x1, y1, x2, y2] (pixel trên ảnh GỐC, xem backend/src/models.py) thành % kích thước ảnh.
 * Dùng % nên khung tự co giãn cùng ảnh ở mọi kích thước màn hình, không cần đo lại khi resize.
 * Toạ độ bị cắt vào trong ảnh; bbox không hợp lệ trả null.
 */
export function bboxToPercent(
  bbox: unknown,
  naturalWidth: number,
  naturalHeight: number,
): PercentBox | null {
  if (!(naturalWidth > 0) || !(naturalHeight > 0)) return null
  if (!Array.isArray(bbox) || bbox.length !== 4) return null
  const nums = bbox.map(Number)
  if (!nums.every(Number.isFinite)) return null

  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max)
  const [ax, ay, bx, by] = nums
  const x1 = clamp(Math.min(ax, bx), naturalWidth)
  const x2 = clamp(Math.max(ax, bx), naturalWidth)
  const y1 = clamp(Math.min(ay, by), naturalHeight)
  const y2 = clamp(Math.max(ay, by), naturalHeight)
  if (x2 - x1 <= 0 || y2 - y1 <= 0) return null

  return {
    left: (x1 / naturalWidth) * 100,
    top: (y1 / naturalHeight) * 100,
    width: ((x2 - x1) / naturalWidth) * 100,
    height: ((y2 - y1) / naturalHeight) * 100,
  }
}

/**
 * Gộp lời khuyên của nhiều biển (nguy hiểm trước), bỏ ý trùng, tối đa maxParts ý.
 * vd "Giảm tốc độ, nhường xe đi ngược chiều" + "Giảm tốc độ, không vượt" -> "Giảm tốc độ, nhường xe đi ngược chiều, không vượt"
 */
export function combineAdvice(signs: readonly Sign[], maxParts = 3): string {
  const parts: string[] = []
  const seen = new Set<string>()
  for (const sign of sortByLevel(signs)) {
    for (const raw of (sign.advice ?? '').split(',')) {
      const part = raw.trim()
      const key = part.toLocaleLowerCase('vi')
      if (part && !seen.has(key)) { seen.add(key); parts.push(part) }
    }
  }
  return parts.slice(0, maxParts)
    .map((part, i) => i === 0 ? part.charAt(0).toLocaleUpperCase('vi') + part.slice(1) : part.charAt(0).toLocaleLowerCase('vi') + part.slice(1))
    .join(', ')
}
