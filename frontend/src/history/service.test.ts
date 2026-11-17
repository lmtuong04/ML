import { describe, expect, it, vi } from 'vitest'
import type { PredictResponse } from '../api/types'
import { HISTORY_LIMIT } from './record'
import { clearHistory, loadHistory, pruneHistory, recordDetection, removeRecord, saveRecord } from './service'
import { createMemoryStore } from './store'
import { sign, validRecord } from './testFixtures'

const quota = () => new DOMException('full', 'QuotaExceededError')
const many = (n: number) => Array.from({ length: n }, (_, i) => validRecord({ id: `r${i}`, createdAt: i }))

describe('loadHistory', () => {
  it('rỗng -> danh sách rỗng', async () => {
    expect(await loadHistory(createMemoryStore())).toEqual([])
  })

  it('mới nhất trước', async () => {
    const store = createMemoryStore(many(3))
    expect((await loadHistory(store)).map((r) => r.id)).toEqual(['r2', 'r1', 'r0'])
  })

  it('bỏ qua và dọn bản ghi hỏng, giữ bản ghi tốt', async () => {
    const store = createMemoryStore([
      validRecord({ id: 'ok' }),
      { id: 'broken-1', v: 1 }, // thiếu createdAt
      { id: 'broken-2', v: 99, createdAt: 1 }, // phiên bản lạ
      'chuỗi rác',
      null,
    ])
    const items = await loadHistory(store)
    expect(items.map((r) => r.id)).toEqual(['ok'])
    // Bản ghi hỏng có id bị xoá; giá trị không có id không thể xoá theo key nên vẫn bị bỏ qua khi đọc
    expect(store.values.filter((v) => typeof v === 'object' && v !== null).map((v) => (v as { id: string }).id)).toEqual(['ok'])
  })

  it('store trả về không phải mảng -> rỗng, không ném lỗi', async () => {
    const store = { ...createMemoryStore(), getAll: async () => 'hỏng' as unknown as unknown[] }
    expect(await loadHistory(store)).toEqual([])
  })

  it('không xoá được bản ghi hỏng vẫn trả kết quả', async () => {
    const store = createMemoryStore([validRecord(), { id: 'x' }])
    store.delete = vi.fn(async () => { throw new Error('locked') })
    expect((await loadHistory(store)).map((r) => r.id)).toEqual(['a'])
  })

  it('IndexedDB không đọc được -> ném lỗi để giao diện báo', async () => {
    const store = { ...createMemoryStore(), getAll: async () => { throw new Error('blocked') } }
    await expect(loadHistory(store)).rejects.toThrow('blocked')
  })
})

describe('saveRecord + giới hạn số mục', () => {
  it(`giữ tối đa ${HISTORY_LIMIT} mục mới nhất`, async () => {
    const store = createMemoryStore(many(HISTORY_LIMIT))
    await saveRecord(store, validRecord({ id: 'new', createdAt: 1000 }))
    const items = await loadHistory(store)
    expect(items).toHaveLength(HISTORY_LIMIT)
    expect(items[0].id).toBe('new')
    expect(items.some((r) => r.id === 'r0')).toBe(false) // cũ nhất bị xoá
    expect(items.some((r) => r.id === 'r1')).toBe(true)
  })

  it('pruneHistory với giới hạn tuỳ chọn', async () => {
    const store = createMemoryStore(many(5))
    await pruneHistory(store, 2)
    expect((await loadHistory(store)).map((r) => r.id)).toEqual(['r4', 'r3'])
  })

  it('hết dung lượng: xoá nửa mục cũ nhất rồi lưu lại', async () => {
    const store = createMemoryStore(many(4))
    const put = store.put
    let fails = 1
    store.put = vi.fn(async (v) => { if (fails-- > 0) throw quota(); return put(v) })
    await saveRecord(store, validRecord({ id: 'new', createdAt: 100 }))
    expect((await loadHistory(store)).map((r) => r.id)).toEqual(['new', 'r3', 'r2'])
  })

  it('hết dung lượng khi không còn gì để xoá: lưu kết quả không kèm ảnh', async () => {
    const store = createMemoryStore()
    const put = store.put
    store.put = vi.fn(async (v) => { if ((v as { image: unknown }).image) throw quota(); return put(v) })
    await saveRecord(store, validRecord({ id: 'new' }))
    const [saved] = await loadHistory(store)
    expect(saved.id).toBe('new')
    expect(saved.image).toBeNull()
    expect(saved.signs).toHaveLength(2)
  })

  it('lỗi khác (không phải hết dung lượng) được ném ra', async () => {
    const store = createMemoryStore()
    store.put = vi.fn(async () => { throw new Error('io') })
    await expect(saveRecord(store, validRecord())).rejects.toThrow('io')
  })

  it('ghi lại cùng id thì thay thế, không nhân đôi', async () => {
    const store = createMemoryStore([validRecord({ id: 'a', fileName: 'cu.jpg' })])
    await saveRecord(store, validRecord({ id: 'a', fileName: 'moi.jpg' }))
    expect((await loadHistory(store)).map((r) => r.fileName)).toEqual(['moi.jpg'])
  })
})

describe('xoá', () => {
  it('xoá từng mục và xoá tất cả', async () => {
    const store = createMemoryStore(many(3))
    await removeRecord(store, 'r1')
    expect((await loadHistory(store)).map((r) => r.id)).toEqual(['r2', 'r0'])
    await clearHistory(store)
    expect(await loadHistory(store)).toEqual([])
  })
})

describe('recordDetection', () => {
  const file = new File(['x'.repeat(2048)], 'anh-1-5139.jpg', { type: 'image/jpeg' })
  const result: PredictResponse = {
    filename: 'anh-1-5139.jpg', inference_time_ms: 1149.9, total_signs: 2, has_warning: true,
    highest_level: 2, highest_level_name: 'Nguy hiểm',
    signs: [sign(1, 'I.423', 1, [710, 486, 807, 587]), sign(2, 'P.131a', 2, [710, 380, 806, 483])],
  }
  const thumbBlob = new Blob(['thumb'], { type: 'image/jpeg' })
  const deps = {
    thumbnail: vi.fn(async () => ({ blob: thumbBlob, width: 960, height: 639, sourceWidth: 2000, sourceHeight: 1331 })),
    orientation: vi.fn(async () => 1 as const),
    now: () => 1234,
    id: () => 'id-1',
  }

  it('lưu thời gian, tên file, ảnh thu nhỏ, danh sách biển (bbox theo ảnh thu nhỏ), mức cao nhất', async () => {
    const store = createMemoryStore()
    await recordDetection(store, file, result, deps)
    const [saved] = await loadHistory(store)
    expect(saved).toMatchObject({
      id: 'id-1', createdAt: 1234, fileName: 'anh-1-5139.jpg', fileSize: 2048, inferenceMs: 1149.9,
      totalSigns: 2, highestLevel: 2, image: { blob: thumbBlob, width: 960, height: 639 },
    })
    expect(saved.signs.map((s) => [s.code, s.level])).toEqual([['I.423', 1], ['P.131a', 2]])
    // [710, 486, 807, 587] × (960/2000, 639/1331), làm tròn 2 chữ số
    expect(saved.signs[0].bbox).toEqual([340.8, 233.32, 387.36, 281.81])
  })

  it('không tạo được ảnh thu nhỏ: vẫn lưu kết quả, không có ảnh, bbox giữ nguyên', async () => {
    const store = createMemoryStore()
    await recordDetection(store, file, result, { ...deps, thumbnail: async () => { throw new Error('canvas') } })
    const [saved] = await loadHistory(store)
    expect(saved.image).toBeNull()
    expect(saved.signs[0].bbox).toEqual([710, 486, 807, 587])
  })

  it('không phát hiện biển: lưu với mức cao nhất null', async () => {
    const store = createMemoryStore()
    await recordDetection(store, file, { ...result, total_signs: 0, signs: [] }, deps)
    const [saved] = await loadHistory(store)
    expect(saved.totalSigns).toBe(0)
    expect(saved.highestLevel).toBeNull()
  })
})
