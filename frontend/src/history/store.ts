/**
 * Lớp lưu trữ thô cho lịch sử nhận diện. Trả về giá trị chưa kiểm tra (unknown):
 * việc kiểm tra dữ liệu hỏng nằm ở record.ts / service.ts để dùng chung cho mọi backend lưu trữ.
 */
export interface RawHistoryStore {
  getAll(): Promise<unknown[]>
  put(value: { id: string }): Promise<void>
  delete(id: IDBValidKey): Promise<void>
  clear(): Promise<void>
}

export const DB_NAME = 'traffic-sign-history'
export const DB_VERSION = 1
export const STORE = 'records'
const MAX_REPAIR_VERSION = 1000
/** Chờ mở DB tối đa (kể cả khi bị tab khác chặn nâng cấp) */
export const OPEN_TIMEOUT_MS = 8_000
/** Mỗi thao tác đọc/ghi tối đa */
export const OP_TIMEOUT_MS = 10_000

/** Tab khác đang giữ kết nối cũ nên không nâng cấp/sửa được DB */
export class StorageBlockedError extends Error {
  constructor(message = 'Lịch sử đang bị một tab khác của ứng dụng giữ. Hãy đóng các tab khác rồi thử lại.') {
    super(message)
    this.name = 'StorageBlockedError'
  }
}

/** Thao tác lưu trữ quá thời gian chờ */
export class StorageTimeoutError extends Error {
  constructor(message = 'Thao tác với bộ nhớ trình duyệt quá thời gian chờ.') {
    super(message)
    this.name = 'StorageTimeoutError'
  }
}

/** Promise với giới hạn thời gian (không huỷ được công việc bên dưới, chỉ ngừng chờ) */
export function withTimeout<T>(promise: Promise<T>, ms: number, error: () => Error = () => new StorageTimeoutError()): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(error()), ms)
    promise.then(
      (value) => { clearTimeout(timer); resolve(value) },
      (reason: unknown) => { clearTimeout(timer); reject(reason) },
    )
  })
}

/**
 * Các bước nâng cấp theo version. migrations[i] đưa DB từ version i lên i + 1.
 * Khi đổi cấu trúc: thêm một bước mới vào cuối và tăng DB_VERSION; không sửa bước cũ.
 */
export type Migration = (db: IDBDatabase, tx: IDBTransaction) => void
export const MIGRATIONS: Migration[] = [
  // 0 -> 1: kho bản ghi, khoá là id
  (db) => { if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }) },
]

export interface IndexedDbOptions {
  version?: number
  migrations?: Migration[]
  openTimeoutMs?: number
  opTimeoutMs?: number
}

const promisify = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })

const transactionDone = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })

const isDomError = (error: unknown, name: string) =>
  typeof error === 'object' && error !== null && (error as { name?: unknown }).name === name

/**
 * IndexedDB: lưu được Blob trực tiếp, dung lượng lớn hơn nhiều so với localStorage (~5 MB, chỉ chuỗi).
 * Xử lý: người dùng mới (chưa có DB), DB version cũ (chạy các bước nâng cấp còn thiếu),
 * DB mới hơn code / bị sửa (VersionError -> mở theo version hiện có), DB thiếu kho (nâng version để tạo lại),
 * nhiều tab (đóng kết nối khi có versionchange; bị chặn thì chờ có giới hạn rồi báo lỗi rõ ràng).
 */
export function createIndexedDbStore(factory: IDBFactory, options: IndexedDbOptions = {}): RawHistoryStore {
  const {
    version: targetVersion = DB_VERSION,
    migrations = MIGRATIONS,
    openTimeoutMs = OPEN_TIMEOUT_MS,
    opTimeoutMs = OP_TIMEOUT_MS,
  } = options
  let dbPromise: Promise<IDBDatabase> | null = null
  let activeDb: IDBDatabase | null = null

  const migrate = (db: IDBDatabase, tx: IDBTransaction | null, oldVersion: number) => {
    if (tx) for (let v = oldVersion; v < migrations.length; v++) migrations[v](db, tx)
    // Luôn bảo đảm có kho dữ liệu (kể cả khi đang sửa DB lên version > số bước nâng cấp)
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
  }

  /** Mở DB; bị chặn thì vẫn chờ (tab kia sẽ đóng khi nhận versionchange), quá hạn thì báo lỗi */
  const openVersion = (version?: number) => new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false
    let blocked = false
    const request = version === undefined ? factory.open(DB_NAME) : factory.open(DB_NAME, version)
    const timer = setTimeout(() => {
      settled = true
      reject(blocked ? new StorageBlockedError() : new StorageTimeoutError('Không mở được bộ nhớ lịch sử (quá thời gian chờ).'))
    }, openTimeoutMs)
    request.onupgradeneeded = (event) => migrate(request.result, request.transaction, event.oldVersion)
    request.onblocked = () => { blocked = true }
    request.onsuccess = () => {
      clearTimeout(timer)
      const db = request.result
      if (settled) { db.close(); return } // mở xong sau khi đã bỏ cuộc: không giữ kết nối thừa
      settled = true
      resolve(db)
    }
    request.onerror = (event) => {
      clearTimeout(timer)
      event.preventDefault?.()
      if (settled) return
      settled = true
      reject(request.error ?? new Error('Không mở được IndexedDB'))
    }
  })

  const connect = async () => {
    let db: IDBDatabase
    try {
      db = await openVersion(targetVersion)
    } catch (error) {
      // DB đã ở version cao hơn code (bị sửa trước đó / bản app mới hơn ở tab khác): mở theo version hiện có
      if (!isDomError(error, 'VersionError')) throw error
      db = await openVersion()
    }
    // DB tồn tại nhưng thiếu kho (tạo dở / bị công cụ khác tạo): nâng version để tạo lại
    if (!db.objectStoreNames.contains(STORE)) {
      const next = Math.max(db.version, targetVersion) + 1
      db.close()
      if (next > MAX_REPAIR_VERSION) throw new Error('Không sửa được IndexedDB')
      db = await openVersion(next)
    }
    activeDb = db
    // Chỉ quên kết nối nếu đây vẫn là kết nối đang dùng (sự kiện của kết nối cũ không ảnh hưởng kết nối mới)
    const forget = () => { if (activeDb === db) { activeDb = null; dbPromise = null } }
    // Tab khác cần nâng cấp: đóng ngay để không chặn họ; lần thao tác sau sẽ mở lại
    db.onversionchange = () => { db.close(); forget() }
    // Trình duyệt đóng kết nối bất thường (xoá dữ liệu trang, lỗi ổ đĩa)
    db.onclose = forget
    return db
  }

  const open = () => {
    if (!dbPromise) {
      const pending: Promise<IDBDatabase> = connect().catch((error: unknown) => {
        if (dbPromise === pending) dbPromise = null // lần sau thử mở lại
        throw error
      })
      dbPromise = pending
    }
    return dbPromise
  }

  const attempt = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) => {
    const tx = (await open()).transaction(STORE, mode)
    const [result] = await Promise.all([promisify(action(tx.objectStore(STORE))), transactionDone(tx)])
    return result
  }

  const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) => {
    try {
      return await withTimeout(attempt(mode, action), opTimeoutMs)
    } catch (error) {
      // Kết nối vừa bị đóng (versionchange / đóng bất thường): mở lại một lần
      if (!isDomError(error, 'InvalidStateError')) throw error
      dbPromise = null
      activeDb = null
      return withTimeout(attempt(mode, action), opTimeoutMs)
    }
  }

  return {
    getAll: () => run('readonly', (s) => s.getAll() as IDBRequest<unknown[]>),
    put: async (value) => { await run('readwrite', (s) => s.put(value)) },
    delete: async (id) => { await run('readwrite', (s) => s.delete(id)) },
    clear: async () => { await run('readwrite', (s) => s.clear()) },
  }
}

/** Lưu trong bộ nhớ (dùng cho test). Cho phép nhét dữ liệu hỏng để kiểm tra khả năng chịu lỗi */
export function createMemoryStore(initial: unknown[] = []): RawHistoryStore & { values: unknown[] } {
  const keyOf = (v: unknown) => (typeof v === 'object' && v !== null ? (v as { id?: unknown }).id : undefined)
  const state = {
    values: [...initial],
    getAll: async () => [...state.values],
    put: async (value: { id: string }) => {
      state.values = [...state.values.filter((v) => keyOf(v) !== value.id), value]
    },
    delete: async (id: IDBValidKey) => {
      state.values = state.values.filter((v) => keyOf(v) !== id)
    },
    clear: async () => {
      state.values = []
    },
  }
  return state
}

let current: RawHistoryStore | null | undefined

/** Store mặc định của app; null khi trình duyệt không có/chặn IndexedDB (lịch sử bị tắt, app vẫn chạy) */
export function getHistoryStore(): RawHistoryStore | null {
  if (current === undefined) {
    let factory: IDBFactory | undefined
    try {
      factory = globalThis.indexedDB // có thể ném lỗi khi trình duyệt chặn lưu trữ
    } catch {
      factory = undefined
    }
    current = factory ? createIndexedDbStore(factory) : null
  }
  return current
}

/** Chỉ dùng trong test: thay store mặc định (undefined = khởi tạo lại theo môi trường) */
export function setHistoryStore(store: RawHistoryStore | null | undefined): void {
  current = store
}
