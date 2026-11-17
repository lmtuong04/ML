// IndexedDB giả lập tối thiểu cho test (jsdom không có IndexedDB). Chỉ dùng trong test.
// Mô phỏng: version + upgradeneeded(oldVersion), VersionError, versionchange/blocked giữa các kết nối,
// kết nối bị đóng (InvalidStateError), và chế độ "treo" (không bao giờ phản hồi).

type Records = Map<IDBValidKey, unknown>
interface DbData { version: number; stores: Map<string, { keyPath: string; records: Records }> }

const later = (fn: () => void) => setTimeout(fn, 0)
const domError = (name: string, message = name) => new DOMException(message, name)

export class FakeConnection {
  closed = false
  onversionchange: ((e: { oldVersion: number; newVersion: number | null }) => void) | null = null
  onclose: (() => void) | null = null
  /** Kết nối "cứng đầu" (bản app cũ ở tab khác): không tự đóng khi nhận versionchange */
  ignoreVersionChange = false
  private readonly factory: FakeIndexedDb
  readonly name: string
  readonly data: DbData

  constructor(factory: FakeIndexedDb, name: string, data: DbData) {
    this.factory = factory
    this.name = name
    this.data = data
  }

  get version() { return this.data.version }
  get objectStoreNames() { return { contains: (n: string) => this.data.stores.has(n), length: this.data.stores.size } }
  createObjectStore(n: string, opts: { keyPath: string }) {
    this.data.stores.set(n, { keyPath: opts.keyPath, records: new Map() })
  }
  close() {
    if (this.closed) return
    this.closed = true
    this.factory.connectionClosed()
  }
  /** Giả lập trình duyệt đóng kết nối ngang (không qua versionchange) */
  forceClose() { this.close(); this.onclose?.() }

  transaction(storeName: string) {
    if (this.closed) throw domError('InvalidStateError', 'The database connection is closing.')
    const store = this.data.stores.get(storeName)
    if (!store) throw domError('NotFoundError')
    const tx = {
      oncomplete: null as null | (() => void),
      onerror: null as null | (() => void),
      onabort: null as null | (() => void),
      error: null,
      objectStore: () => {
        const req = <T>(fn: () => T) => {
          const r = { result: undefined as T | undefined, error: null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) }
          later(() => {
            r.result = fn()
            r.onsuccess?.()
            later(() => tx.oncomplete?.())
          })
          return r
        }
        return {
          getAll: () => req(() => [...store.records.values()].map((v) => structuredClone(v))),
          put: (v: Record<string, IDBValidKey>) => req(() => { store.records.set(v[store.keyPath], v); return v[store.keyPath] }),
          delete: (k: IDBValidKey) => req(() => { store.records.delete(k) }),
          clear: () => req(() => { store.records.clear() }),
        }
      },
    }
    return tx
  }
}

export class FakeIndexedDb {
  readonly dbs = new Map<string, DbData>()
  readonly connections: FakeConnection[] = []
  /** true: open() không bao giờ phản hồi (giả lập trình duyệt treo) */
  hang = false
  readonly upgrades: { oldVersion: number; newVersion: number }[] = []
  private waiters: (() => void)[] = []

  /** Tạo sẵn DB (giả lập dữ liệu có từ trước) */
  seed(name: string, version: number, stores: Record<string, unknown[]> = {}) {
    const data: DbData = { version, stores: new Map() }
    for (const [s, values] of Object.entries(stores)) {
      data.stores.set(s, { keyPath: 'id', records: new Map(values.map((v) => [(v as { id: IDBValidKey }).id, v])) })
    }
    this.dbs.set(name, data)
  }

  /** Mở một kết nối "tab khác" ngoài app */
  async connectRaw(name: string, version?: number) {
    const req = this.open(name, version)
    return new Promise<FakeConnection>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result as FakeConnection)
      req.onerror = () => reject(req.error)
    })
  }

  openConnections() { return this.connections.filter((c) => !c.closed) }
  connectionClosed() { const w = this.waiters; this.waiters = []; w.forEach((f) => f()) }

  open(name: string, version?: number) {
    const req = {
      result: undefined as FakeConnection | undefined,
      error: null as DOMException | null,
      transaction: null as object | null,
      onsuccess: null as null | (() => void),
      onerror: null as null | ((e: { preventDefault(): void }) => void),
      onupgradeneeded: null as null | ((e: { oldVersion: number; newVersion: number }) => void),
      onblocked: null as null | (() => void),
    }
    if (this.hang) return req
    later(() => {
      const existing = this.dbs.get(name)
      const current = existing?.version ?? 0
      const target = version ?? (current || 1)
      if (target < current) {
        req.error = domError('VersionError', `The requested version (${target}) is less than the existing version (${current}).`)
        req.onerror?.({ preventDefault() {} })
        return
      }
      const succeed = (data: DbData) => {
        const conn = new FakeConnection(this, name, data)
        this.connections.push(conn)
        req.result = conn
        return conn
      }
      if (target === current && existing) {
        succeed(existing)
        req.onsuccess?.()
        return
      }
      // Cần nâng cấp: báo versionchange cho các kết nối đang mở; còn kết nối nào thì bị chặn, chờ tới khi chúng đóng
      const others = this.openConnections().filter((c) => c.name === name)
      others.forEach((c) => { if (!c.ignoreVersionChange) c.onversionchange?.({ oldVersion: current, newVersion: target }) })
      const proceed = () => {
        if (this.openConnections().some((c) => c.name === name)) {
          this.waiters.push(proceed)
          return
        }
        const data = existing ?? { version: 0, stores: new Map() }
        data.version = target
        this.dbs.set(name, data)
        const conn = succeed(data)
        req.transaction = {}
        this.upgrades.push({ oldVersion: current, newVersion: target })
        req.onupgradeneeded?.({ oldVersion: current, newVersion: target })
        void conn
        req.onsuccess?.()
      }
      if (this.openConnections().some((c) => c.name === name)) req.onblocked?.()
      proceed()
    })
    return req
  }
}
