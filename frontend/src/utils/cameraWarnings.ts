import type { Sign } from '../api/types'
import { combineAdvice, sortByLevel, toLevel } from './detection'

export const CAMERA_CONFIDENCE = 0.65
export const CAMERA_DET_CONFIDENCE = 0.35
/** Biển đã đọc phải vắng khỏi khung hình ngần này mới được đọc lại (gặp lại lần mới) */
export const WARNING_FORGET_MS = 5_000
/** Khung mới chồng lên khung biển vừa đọc từ mức này: coi là cùng biển bị nhận lệch mã, không đọc lại */
export const SAME_SIGN_IOU = 0.3
/** Mỗi câu đọc tối đa ngần này biển (câu ngắn để hàng đợi chạy nhanh); biển còn lại đọc ở câu sau */
export const MAX_SPOKEN_SIGNS = 3
/** Đủ chắc chắn thì đọc ngay ở frame đầu, không chờ frame thứ 2 (biển chỉ lướt qua 1-2 giây) */
export const FAST_CONFIDENCE = 0.85
export const FAST_DET_CONFIDENCE = 0.5
/** Biển chờ trong hàng đợi quá lâu thì bỏ: xe có thể đã đi qua chỗ áp dụng biển */
export const QUEUE_MAX_AGE_MS = 8_000

export function reliableSigns(signs: readonly Sign[]): Sign[] {
  return signs.filter((s) => Number.isFinite(s.confidence) && s.confidence >= CAMERA_CONFIDENCE
    && Number.isFinite(s.det_confidence) && s.det_confidence >= CAMERA_DET_CONFIDENCE)
}

const isConfident = (s: Sign) => s.confidence >= FAST_CONFIDENCE && s.det_confidence >= FAST_DET_CONFIDENCE
/** Biển tốc độ còn hiệu lực cả đoạn đường: đọc trễ vẫn có ích, không bỏ khỏi hàng đợi */
const isLasting = (s: Sign) => s.code.startsWith('P.127')
/** Bỏ đơn vị cho câu ngắn: "Tốc độ tối đa 50 km/h" -> "Tốc độ tối đa 50" */
const dropUnits = (text: string) => text.replace(/\s*km\/h/gi, '')
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('vi') + text.slice(1)
const spokenName = (sign: Sign) => dropUnits(sign.name.trim() || sign.code)

/**
 * Câu đọc ngắn: tên biển + ý lời khuyên đầu tiên, vd "Tốc độ tối đa 50. Giảm tốc độ." (~1,8 s).
 * Không có "Phía trước có biển...": tiếng báo phát trước đã báo có biển, câu dài làm lỡ biển sau.
 */
export function spokenWarning(sign: Sign): string {
  return spokenWarnings([sign])
}

/** Một câu cho vài biển (đã xếp nguy hiểm trước), vd "Cấm xe đạp, tốc độ tối đa 50 và đường hầm. Giảm tốc độ." */
export function spokenWarnings(signs: readonly Sign[]): string {
  if (!signs.length) return ''
  const names = signs.slice(0, MAX_SPOKEN_SIGNS).map((s) => {
    const name = spokenName(s)
    return name.charAt(0).toLocaleLowerCase('vi') + name.slice(1)
  })
  const rest = signs.length - names.length
  const list = rest > 0
    ? `${names.join(', ')} và ${rest} biển khác`
    : names.length > 1 ? `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}` : names[0]
  const advice = dropUnits(combineAdvice(signs, 1))
  return `${capitalize(list)}.${advice ? ` ${advice}.` : ''}`
}

function iou(a: Sign['bbox'], b: Sign['bbox']): number {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (w <= 0 || h <= 0) return 0
  const inter = w * h
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
  return union > 0 ? inter / union : 0
}

/**
 * Chống đọc lặp: mỗi biển chỉ đọc MỘT lần trong suốt thời gian còn trong khung hình.
 * IDs restart every frame: keyed by sign code, plus box position to absorb code flicker.
 */
export class CameraWarningGate {
  private previous = new Set<string>()
  private lastSeenAt = -Infinity
  /** Biển đã đọc: lần cuối còn thấy + vị trí khung gần nhất */
  private announced = new Map<string, { seenAt: number, bbox: Sign['bbox'] }>()

  /**
   * Biển MỚI trong frame này (nguy hiểm trước, mỗi mã một lần), hoặc [] nếu không có.
   * Biển đủ chắc chắn được nhận ngay ở frame đầu; biển khác phải thấy ở 2 frame liên tiếp.
   */
  next(signs: readonly Sign[], now: number): Sign[] {
    const sorted = sortByLevel(reliableSigns(signs))
    // Biển đã đọc mà vắng đủ lâu: quên để lần gặp sau được đọc lại; còn trong khung: cập nhật
    for (const [code, known] of this.announced) {
      if (now - known.seenAt >= WARNING_FORGET_MS) this.announced.delete(code)
    }
    for (const s of sorted) {
      const known = this.announced.get(s.code)
      if (known) { known.seenAt = now; known.bbox = s.bbox }
    }
    const confirmed = now - this.lastSeenAt < 4_000
    const due = new Map<string, Sign>()
    for (const s of sorted) {
      if (due.has(s.code) || this.announced.has(s.code)) continue
      if (!isConfident(s) && !(confirmed && this.previous.has(s.code))) continue
      // Cùng chỗ với biển vừa đọc nhưng khác mã: classifier đổi ý giữa các frame, không phải biển mới
      if ([...this.announced.values()].some((known) => iou(known.bbox, s.bbox) >= SAME_SIGN_IOU)) continue
      due.set(s.code, s)
    }
    this.previous = new Set(sorted.map((s) => s.code))
    this.lastSeenAt = now
    const chosen = [...due.values()]
    for (const s of chosen) this.announced.set(s.code, { seenAt: now, bbox: s.bbox })
    return chosen
  }

  reset() {
    this.previous.clear()
    this.announced.clear()
    this.lastSeenAt = -Infinity
  }
}

/**
 * Hàng đợi nhắc nhở: biển mới xếp hàng, đọc lần lượt khi giọng đọc rảnh.
 * Nguy hiểm hơn đứng trước, cùng mức thì theo thứ tự xuất hiện; chờ quá lâu thì bỏ (trừ biển tốc độ).
 */
export class WarningQueue {
  private items: { sign: Sign, at: number }[] = []

  push(signs: readonly Sign[], now: number) {
    for (const sign of signs) {
      if (!this.items.some((item) => item.sign.code === sign.code)) this.items.push({ sign, at: now })
    }
  }

  private prune(now: number) {
    this.items = this.items.filter((item) => isLasting(item.sign) || now - item.at < QUEUE_MAX_AGE_MS)
  }

  /** Mức nguy hiểm cao nhất đang chờ, null nếu trống */
  topLevel(now: number): number | null {
    this.prune(now)
    return this.items.length ? Math.max(...this.items.map((item) => toLevel(item.sign.level))) : null
  }

  /** Lấy tối đa MAX_SPOKEN_SIGNS biển ưu tiên nhất ra để đọc */
  take(now: number): Sign[] {
    this.prune(now)
    this.items.sort((a, b) => toLevel(b.sign.level) - toLevel(a.sign.level) || a.at - b.at)
    return this.items.splice(0, MAX_SPOKEN_SIGNS).map((item) => item.sign)
  }

  clear() {
    this.items = []
  }
}
