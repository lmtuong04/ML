import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeIndexedDb } from './fakeIndexedDb'
import {
  createIndexedDbStore, DB_NAME, STORE, StorageBlockedError, StorageTimeoutError, withTimeout,
  type IndexedDbOptions, type Migration,
} from './store'

const make = (fake: FakeIndexedDb, options: IndexedDbOptions = {}) =>
  createIndexedDbStore(fake as unknown as IDBFactory, { openTimeoutMs: 200, opTimeoutMs: 500, ...options })
const rec = (id: string) => ({ id, v: 1 })

afterEach(() => { vi.useRealTimers() })

describe('IndexedDB: mở và nâng cấp', () => {
  it('người dùng mới (chưa có DB): tạo DB version 1 + kho, lưu/đọc/xoá được', async () => {
    const fake = new FakeIndexedDb()
    const store = make(fake)
    expect(await store.getAll()).toEqual([])
    await store.put(rec('a'))
    await store.put(rec('b'))
    await store.delete('a')
    expect(await store.getAll()).toEqual([rec('b')])
    await store.clear()
    expect(await store.getAll()).toEqual([])
    expect(fake.upgrades).toEqual([{ oldVersion: 0, newVersion: 1 }])
    expect(fake.dbs.get(DB_NAME)?.stores.has(STORE)).toBe(true)
  })

  it('DB version cũ: chỉ chạy các bước nâng cấp còn thiếu, giữ nguyên dữ liệu', async () => {
    const fake = new FakeIndexedDb()
    fake.seed(DB_NAME, 1, { [STORE]: [rec('cu')] })
    const step0 = vi.fn<Migration>()
    const step1 = vi.fn<Migration>()
    const store = make(fake, { version: 2, migrations: [step0, step1] })
    expect(await store.getAll()).toEqual([rec('cu')])
    expect(step0).not.toHaveBeenCalled()
    expect(step1).toHaveBeenCalledTimes(1)
    expect(fake.upgrades).toEqual([{ oldVersion: 1, newVersion: 2 }])
  })

  it('DB mới hơn code (VersionError): mở theo version hiện có, đọc được dữ liệu', async () => {
    const fake = new FakeIndexedDb()
    fake.seed(DB_NAME, 3, { [STORE]: [rec('x')] })
    expect(await make(fake).getAll()).toEqual([rec('x')])
    expect(fake.dbs.get(DB_NAME)?.version).toBe(3)
  })

  it('DB có sẵn nhưng thiếu kho (tạo dở): nâng version để tạo lại, rồi dùng bình thường', async () => {
    const fake = new FakeIndexedDb()
    fake.seed(DB_NAME, 1)
    const store = make(fake)
    await store.put(rec('a'))
    expect(await store.getAll()).toEqual([rec('a')])
    expect(fake.dbs.get(DB_NAME)?.version).toBe(2)
    expect(fake.openConnections()).toHaveLength(1) // kết nối thiếu kho đã được đóng
  })
})

describe('IndexedDB: nhiều tab', () => {
  it('tab khác nâng cấp DB: app đóng kết nối ngay (không chặn tab kia), lần sau tự mở lại', async () => {
    const fake = new FakeIndexedDb()
    const store = make(fake)
    await store.put(rec('a'))
    const [appConn] = fake.openConnections()

    const other = await fake.connectRaw(DB_NAME, 2) // tab chạy bản app mới hơn
    expect(appConn.closed).toBe(true)
    other.close()

    expect(await store.getAll()).toEqual([rec('a')]) // mở lại theo version 2 hiện có
  })

  it('bị tab khác chặn khi cần sửa DB: chờ có giới hạn rồi báo StorageBlockedError; tab kia đóng thì thử lại được', async () => {
    const fake = new FakeIndexedDb()
    fake.seed(DB_NAME, 1) // thiếu kho -> app cần nâng version
    const stubborn = await fake.connectRaw(DB_NAME) // tab bản cũ không tự đóng
    stubborn.ignoreVersionChange = true
    const store = make(fake)

    await expect(store.getAll()).rejects.toBeInstanceOf(StorageBlockedError)

    stubborn.close() // người dùng đóng tab kia -> yêu cầu mở muộn hoàn tất
    await new Promise((r) => setTimeout(r, 10))
    expect(fake.openConnections()).toHaveLength(0) // kết nối mở muộn bị đóng, không rò rỉ

    await store.put(rec('a'))
    expect(await store.getAll()).toEqual([rec('a')])
  })

  it('kết nối bị trình duyệt đóng ngang: thao tác sau tự mở lại', async () => {
    const fake = new FakeIndexedDb()
    const store = make(fake)
    await store.put(rec('a'))
    fake.openConnections()[0].forceClose()
    expect(await store.getAll()).toEqual([rec('a')])
  })

  it('kết nối đã đóng nhưng app chưa biết (InvalidStateError): mở lại một lần rồi thành công', async () => {
    const fake = new FakeIndexedDb()
    const store = make(fake)
    await store.put(rec('a'))
    fake.openConnections()[0].close() // không phát sự kiện nào
    expect(await store.getAll()).toEqual([rec('a')])
  })
})

describe('IndexedDB: không bao giờ chờ mãi', () => {
  it('trình duyệt không phản hồi khi mở DB -> StorageTimeoutError', async () => {
    const fake = new FakeIndexedDb()
    fake.hang = true
    await expect(make(fake).getAll()).rejects.toBeInstanceOf(StorageTimeoutError)
  })

  it('sau khi hết treo thì thử lại được', async () => {
    const fake = new FakeIndexedDb()
    fake.hang = true
    const store = make(fake)
    await expect(store.getAll()).rejects.toBeInstanceOf(StorageTimeoutError)
    fake.hang = false
    expect(await store.getAll()).toEqual([])
  })

  it('withTimeout: trả kết quả nếu kịp, báo lỗi nếu quá hạn', async () => {
    vi.useFakeTimers()
    await expect(withTimeout(Promise.resolve(1), 100)).resolves.toBe(1)
    const slow = withTimeout(new Promise(() => {}), 100)
    vi.advanceTimersByTime(100)
    await expect(slow).rejects.toBeInstanceOf(StorageTimeoutError)
  })
})
