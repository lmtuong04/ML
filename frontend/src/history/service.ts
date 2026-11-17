import type { PredictResponse } from '../api/types'
import { readFileOrientation, type ExifOrientation } from '../utils/exifOrientation'
import { makeThumbnail, type Thumbnail } from '../utils/thumbnail'
import {
  createRecord, HISTORY_LIMIT, newRecordId, parseRecord, sortNewestFirst, toThumbnailSpace,
  type HistoryImage, type HistoryRecord,
} from './record'
import type { RawHistoryStore } from './store'

const keyOf = (v: unknown): IDBValidKey | undefined => {
  if (typeof v !== 'object' || v === null) return undefined
  const id = (v as { id?: unknown }).id
  return typeof id === 'string' || typeof id === 'number' ? id : undefined
}

/**
 * Đọc lịch sử, mới nhất trước. Bản ghi hỏng bị bỏ qua và được dọn (best-effort) để không tích tụ.
 * Không ném lỗi vì dữ liệu hỏng; chỉ ném khi bản thân IndexedDB không đọc được.
 */
export async function loadHistory(store: RawHistoryStore): Promise<HistoryRecord[]> {
  const raw = await store.getAll()
  const records: HistoryRecord[] = []
  const broken: IDBValidKey[] = []
  for (const value of Array.isArray(raw) ? raw : []) {
    const record = parseRecord(value)
    if (record) records.push(record)
    else {
      const key = keyOf(value)
      if (key !== undefined) broken.push(key)
    }
  }
  await Promise.all(broken.map((key) => store.delete(key).catch(() => undefined)))
  return sortNewestFirst(records)
}

const isQuotaError = (error: unknown) =>
  error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')

/** Giữ tối đa `limit` bản ghi mới nhất (tính cả bản vừa thêm) */
export async function pruneHistory(store: RawHistoryStore, limit = HISTORY_LIMIT): Promise<void> {
  const records = await loadHistory(store)
  await Promise.all(records.slice(Math.max(0, limit)).map((r) => store.delete(r.id)))
}

/**
 * Lưu một bản ghi rồi cắt bớt về `limit` mục. Nếu trình duyệt báo hết dung lượng:
 * xoá dần nửa số mục cũ nhất và thử lại; hết mục để xoá mà vẫn đầy thì bỏ ảnh, chỉ lưu kết quả.
 */
export async function saveRecord(store: RawHistoryStore, record: HistoryRecord, limit = HISTORY_LIMIT): Promise<void> {
  let current = record
  for (;;) {
    try {
      await store.put(current)
      break
    } catch (error) {
      if (!isQuotaError(error)) throw error
      const others = (await loadHistory(store)).filter((r) => r.id !== current.id)
      if (others.length > 0) {
        const drop = others.slice(Math.floor(others.length / 2)) // nửa cũ hơn
        await Promise.all(drop.map((r) => store.delete(r.id)))
      } else if (current.image) {
        current = { ...current, image: null }
      } else {
        throw error
      }
    }
  }
  await pruneHistory(store, limit)
}

export const removeRecord = (store: RawHistoryStore, id: string) => store.delete(id)
export const clearHistory = (store: RawHistoryStore) => store.clear()

export interface RecordDeps {
  thumbnail: (file: Blob) => Promise<Thumbnail>
  orientation: (file: Blob) => Promise<ExifOrientation>
  now: () => number
  id: () => string
}

const defaultDeps: RecordDeps = {
  thumbnail: (file) => makeThumbnail(file),
  orientation: readFileOrientation,
  now: () => Date.now(),
  id: newRecordId,
}

/**
 * Lưu một lần nhận diện thành công: tạo ảnh thu nhỏ, quy bbox về ảnh thu nhỏ, ghi vào store.
 * Không tạo được ảnh (ảnh lỗi, trình duyệt không hỗ trợ canvas) thì vẫn lưu kết quả, không có ảnh.
 */
export async function recordDetection(
  store: RawHistoryStore,
  file: File,
  result: PredictResponse,
  deps: Partial<RecordDeps> = {},
): Promise<HistoryRecord> {
  const { thumbnail, orientation, now, id } = { ...defaultDeps, ...deps }
  const rawSigns = Array.isArray(result.signs) ? result.signs : []
  let signs = rawSigns
  let image: HistoryImage | null = null
  try {
    const [thumb, exif] = await Promise.all([thumbnail(file), orientation(file)])
    signs = toThumbnailSpace(rawSigns, exif, thumb.sourceWidth, thumb.sourceHeight, thumb.width, thumb.height)
    image = { blob: thumb.blob, width: thumb.width, height: thumb.height }
  } catch {
    signs = rawSigns
    image = null
  }
  const record = createRecord(file, result, signs, image, now(), id())
  await saveRecord(store, record)
  return record
}
