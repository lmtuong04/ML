import { useCallback, useEffect, useRef, useState } from 'react'
import type { PredictResponse } from '../api/types'
import type { HistoryRecord } from './record'
import { clearHistory, loadHistory, recordDetection, removeRecord } from './service'
import { getHistoryStore, StorageBlockedError, StorageTimeoutError, withTimeout, type RawHistoryStore } from './store'

/** Trang lịch sử không được quay mãi: quá thời gian này thì chuyển sang lỗi có nút Thử lại */
export const LOAD_TIMEOUT_MS = 12_000
const CHANNEL = 'traffic-sign-history'

export type HistoryState =
  | { status: 'loading'; items: HistoryRecord[] }
  | { status: 'ready'; items: HistoryRecord[] }
  /** Trình duyệt không có / chặn IndexedDB: thử lại cũng không được */
  | { status: 'unsupported'; items: HistoryRecord[]; message: string }
  /** Lỗi tạm thời (bị tab khác chặn, quá thời gian, lỗi đọc): có thể thử lại */
  | { status: 'error'; items: HistoryRecord[]; message: string }

export const UNSUPPORTED = 'Trình duyệt không hỗ trợ hoặc đang chặn lưu trữ (IndexedDB), nên không thể lưu lịch sử.'

export function loadErrorMessage(error: unknown): string {
  if (error instanceof StorageBlockedError) return error.message
  if (error instanceof StorageTimeoutError) return 'Đọc lịch sử quá thời gian chờ. Hãy đóng bớt các tab của ứng dụng rồi bấm Thử lại.'
  return 'Không đọc được lịch sử đã lưu trên trình duyệt. Bấm Thử lại; nếu vẫn lỗi, dùng Xoá tất cả để làm mới.'
}

/** Báo cho các tab khác của app biết lịch sử vừa đổi (lưu / xoá) */
function notifyChanged() {
  if (typeof BroadcastChannel === 'undefined') return
  try {
    const channel = new BroadcastChannel(CHANNEL)
    channel.postMessage('changed')
    channel.close()
  } catch {
    // Không có kênh liên tab: tab khác sẽ thấy thay đổi khi tải lại
  }
}

/** Danh sách lịch sử + xoá từng mục / xoá tất cả + thử lại. Lỗi lưu trữ chỉ hiện thông báo, không làm sập trang. */
export function useHistory(store: RawHistoryStore | null = getHistoryStore()) {
  const [state, setState] = useState<HistoryState>(
    store ? { status: 'loading', items: [] } : { status: 'unsupported', items: [], message: UNSUPPORTED },
  )
  const [error, setError] = useState<string | null>(null)
  const request = useRef(0) // chỉ kết quả của lần đọc mới nhất được ghi vào state

  const load = useCallback(async (showLoading: boolean) => {
    if (!store) return
    const id = ++request.current
    if (showLoading) setState((prev) => ({ status: 'loading', items: prev.items }))
    try {
      const items = await withTimeout(loadHistory(store), LOAD_TIMEOUT_MS)
      if (id === request.current) setState({ status: 'ready', items })
    } catch (reason) {
      if (id === request.current) setState({ status: 'error', items: [], message: loadErrorMessage(reason) })
    }
  }, [store])

  useEffect(() => {
    if (!store) return
    // oxlint-disable-next-line react/set-state-in-effect
    void load(false)
    // Tab khác lưu / xoá -> tải lại
    let channel: BroadcastChannel | null = null
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(CHANNEL)
        channel.onmessage = () => { void load(false) }
      } catch {
        channel = null
      }
    }
    // Kết quả đọc cũ (nếu store đổi) bị bỏ nhờ bộ đếm request trong load()
    return () => channel?.close()
  }, [store, load])

  const retry = useCallback(() => load(true), [load])

  const mutate = useCallback(async (action: (s: RawHistoryStore) => Promise<void>, failMessage: string) => {
    if (!store) return
    setError(null)
    try {
      await action(store)
      notifyChanged()
    } catch {
      setError(failMessage)
    }
    await load(false)
  }, [store, load])

  const remove = useCallback(
    (id: string) => mutate((s) => removeRecord(s, id), 'Không xoá được mục này. Vui lòng thử lại.'),
    [mutate],
  )
  const clear = useCallback(
    () => mutate((s) => clearHistory(s), 'Không xoá được lịch sử. Vui lòng thử lại.'),
    [mutate],
  )

  return { ...state, error, retry, remove, clear }
}

/**
 * Gọi trong trang nhận diện: mỗi kết quả thành công được lưu đúng một lần.
 * Lưu chạy nền; lỗi lưu (hết dung lượng, bị chặn) không ảnh hưởng luồng nhận diện.
 */
export function useRecordHistory(
  file: File | null,
  result: PredictResponse | null,
  store: RawHistoryStore | null = getHistoryStore(),
) {
  const saved = useRef(new WeakSet<PredictResponse>())

  useEffect(() => {
    if (!store || !file || !result || saved.current.has(result)) return
    saved.current.add(result)
    recordDetection(store, file, result)
      .then(notifyChanged)
      .catch((error: unknown) => {
        console.warn('Không lưu được lịch sử nhận diện', error)
      })
  }, [store, file, result])
}
