import type { PredictResponse, Sign, Top5Item, WarningLevel } from '../api/types'
import { highestLevel, toLevel } from '../utils/detection'
import { orientBbox, type ExifOrientation } from '../utils/exifOrientation'

/** Số lần nhận diện tối đa được giữ lại; đầy thì xoá lần cũ nhất */
export const HISTORY_LIMIT = 30
export const RECORD_VERSION = 1

/** Ảnh thu nhỏ đã xoay đúng chiều (không còn EXIF), cạnh dài ≤ 960 px */
export interface HistoryImage {
  blob: Blob
  width: number
  height: number
}

/** Một lần nhận diện thành công được lưu ở IndexedDB */
export interface HistoryRecord {
  v: typeof RECORD_VERSION
  id: string
  createdAt: number // epoch ms
  fileName: string
  fileSize: number
  inferenceMs: number
  totalSigns: number
  highestLevel: WarningLevel | null // null = không phát hiện biển nào
  /** bbox đã quy về hệ pixel của `image` (ảnh thu nhỏ). Không có ảnh thì giữ nguyên bbox backend */
  signs: Sign[]
  image: HistoryImage | null
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
const num = (v: unknown, fallback = 0) => (isFiniteNumber(v) ? v : fallback)

function parseTop5(value: unknown): Top5Item[] {
  if (!Array.isArray(value)) return []
  return value.filter(isObject).map((t) => ({ code: str(t.code), name: str(t.name), confidence: num(t.confidence) }))
}

/** Một biển hỏng (thiếu mã) thì bỏ; trường phụ thiếu thì điền mặc định để giao diện T8 vẫn hiển thị được */
export function parseSign(value: unknown, index: number): Sign | null {
  if (!isObject(value) || typeof value.code !== 'string' || value.code === '') return null
  const level = toLevel(value.level)
  const bbox = Array.isArray(value.bbox) && value.bbox.length === 4 && value.bbox.every(isFiniteNumber)
    ? (value.bbox as Sign['bbox'])
    : ([0, 0, 0, 0] as Sign['bbox']) // khung rỗng: bboxToPercent loại bỏ, không vẽ
  const sign: Sign = {
    sign_id: isFiniteNumber(value.sign_id) ? value.sign_id : index + 1,
    code: value.code,
    name: str(value.name, value.code),
    warning: str(value.warning),
    level,
    level_name: str(value.level_name),
    confidence: num(value.confidence),
    det_confidence: num(value.det_confidence),
    bbox,
    top5: parseTop5(value.top5),
  }
  if (typeof value.advice === 'string') sign.advice = value.advice
  return sign
}

function parseImage(value: unknown): HistoryImage | null {
  if (!isObject(value) || !(value.blob instanceof Blob) || value.blob.size === 0) return null
  if (!isFiniteNumber(value.width) || !isFiniteNumber(value.height) || value.width <= 0 || value.height <= 0) return null
  return { blob: value.blob, width: value.width, height: value.height }
}

/**
 * Kiểm tra một bản ghi đọc từ trình duyệt. Dữ liệu có thể hỏng (sửa tay, phiên bản cũ, lỗi ghi):
 * thiếu id / thời gian / sai phiên bản -> null (bỏ cả bản ghi); trường phụ hỏng -> sửa về mặc định.
 */
export function parseRecord(value: unknown): HistoryRecord | null {
  if (!isObject(value) || value.v !== RECORD_VERSION) return null
  if (typeof value.id !== 'string' || value.id === '' || !isFiniteNumber(value.createdAt)) return null
  const signs = Array.isArray(value.signs)
    ? value.signs.flatMap((s, i) => {
        const sign = parseSign(s, i)
        return sign ? [sign] : []
      })
    : []
  return {
    v: RECORD_VERSION,
    id: value.id,
    createdAt: value.createdAt,
    fileName: str(value.fileName, 'ảnh không tên'),
    fileSize: num(value.fileSize),
    inferenceMs: num(value.inferenceMs),
    totalSigns: signs.length,
    highestLevel: highestLevel(signs), // tính lại từ danh sách biển, không tin trường đã lưu
    signs,
    image: parseImage(value.image),
  }
}

/** Mới nhất lên đầu */
export function sortNewestFirst(records: readonly HistoryRecord[]): HistoryRecord[] {
  return [...records].sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
}

/**
 * Đổi bbox backend (pixel thô của file gốc) sang hệ pixel ảnh thu nhỏ đã xoay đúng chiều.
 * sourceWidth/sourceHeight: kích thước ảnh gốc SAU khi trình duyệt áp EXIF (naturalWidth/Height).
 */
export function toThumbnailSpace(
  signs: readonly Sign[],
  orientation: ExifOrientation,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
): Sign[] {
  const sx = width / sourceWidth
  const sy = height / sourceHeight
  const round = (v: number) => Math.round(v * 100) / 100
  return signs.map((sign) => {
    const oriented = orientBbox(sign.bbox, sourceWidth, sourceHeight, orientation)
    if (!Array.isArray(oriented) || oriented.length !== 4 || !oriented.every(isFiniteNumber)) return sign
    const [x1, y1, x2, y2] = oriented as number[]
    return { ...sign, bbox: [round(x1 * sx), round(y1 * sy), round(x2 * sx), round(y2 * sy)] }
  })
}

let fallbackCounter = 0
export function newRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  fallbackCounter += 1
  return `${Date.now().toString(36)}-${fallbackCounter}-${Math.random().toString(36).slice(2)}`
}

/** Tạo bản ghi từ một lần nhận diện thành công */
export function createRecord(
  file: File,
  result: PredictResponse,
  signs: Sign[],
  image: HistoryImage | null,
  now: number,
  id: string,
): HistoryRecord {
  return {
    v: RECORD_VERSION,
    id,
    createdAt: now,
    fileName: file.name,
    fileSize: file.size,
    inferenceMs: num(result.inference_time_ms),
    totalSigns: signs.length,
    highestLevel: highestLevel(signs),
    signs,
    image,
  }
}
