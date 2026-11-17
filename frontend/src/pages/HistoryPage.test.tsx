import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { createMemoryStore, setHistoryStore, StorageBlockedError, type RawHistoryStore } from '../history/store'
import { LOAD_TIMEOUT_MS, useRecordHistory } from '../history/useHistory'
import { sign, validRecord } from '../history/testFixtures'
import HistoryPage from './HistoryPage'

// jsdom không có canvas: giả lập tạo ảnh thu nhỏ (dùng ở test lưu từ tab Nhận diện)
vi.mock('../utils/thumbnail', () => ({
  makeThumbnail: vi.fn(async () => ({ blob: new Blob(['t'], { type: 'image/jpeg' }), width: 10, height: 10, sourceWidth: 10, sourceHeight: 10 })),
}))

// Lần mới nhất: ảnh test thật (I.423 + P.131a), bbox đã quy về ảnh thu nhỏ 960x639
const demo = validRecord({
  id: 'demo', createdAt: Date.UTC(2026, 10, 17, 3, 0, 0), fileName: 'anh-1-5139.jpg',
  signs: [sign(1, 'I.423', 1, [340.8, 233.32, 387.36, 281.81]), sign(2, 'P.131a', 2, [340.8, 182.43, 386.88, 231.87])],
})
const older = validRecord({
  id: 'older', createdAt: Date.UTC(2026, 10, 16, 3, 0, 0), fileName: 'duong-trong.jpg',
  signs: [], totalSigns: 0, highestLevel: null,
})

const renderPage = (store: RawHistoryStore | null, path = '/history') => {
  setHistoryStore(store)
  return render(<MemoryRouter initialEntries={[path]}><HistoryPage /></MemoryRouter>)
}
const list = () => screen.findByRole('list', { name: 'Danh sách lịch sử nhận diện' })
const items = async () => within(await list()).getAllByRole('listitem')
const detail = () => screen.getByRole('heading', { name: 'Kết quả đã lưu' }).parentElement!

beforeEach(() => {
  let n = 0
  URL.createObjectURL = vi.fn(() => `blob:h${++n}`)
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  setHistoryStore(undefined)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('T10: trang Lịch sử', () => {
  it('chưa có lịch sử -> hướng dẫn đi nhận diện ảnh', async () => {
    renderPage(createMemoryStore())
    expect(await screen.findByText(/Chưa có lịch sử/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Nhận diện một ảnh' }).getAttribute('href')).toBe('/')
    expect(screen.queryByRole('button', { name: 'Xoá tất cả' })).toBeNull()
  })

  it('danh sách mới nhất trước: tên file, thời gian, số biển, mức cao nhất; mặc định mở lần mới nhất', async () => {
    renderPage(createMemoryStore([older, demo]))
    const [first, second] = await items()
    expect(first.textContent).toContain('anh-1-5139.jpg')
    expect(first.textContent).toContain('2 biển')
    expect(within(first).getByText('Nguy hiểm').className).toBe('level level-2')
    expect(second.textContent).toContain('Không phát hiện biển')
    expect(screen.getByRole('heading', { name: 'Đã lưu (2)' })).toBeTruthy()

    // Chi tiết = T8: banner đỏ + bảng
    expect(within(detail()).getByRole('alert').textContent).toContain('Cảnh báo: Nguy hiểm')
    const rows = within(within(detail()).getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.querySelector('.sign-code')!.textContent)).toEqual(['P.131a', 'I.423'])
  })

  it('xem lại bbox như T7: khung đặt theo ảnh thu nhỏ đã lưu', async () => {
    renderPage(createMemoryStore([demo]))
    const img = await screen.findByAltText(/^Ảnh kết quả nhận diện: 2 biển báo/) as HTMLImageElement
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 960 })
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 639 })
    fireEvent.load(img)
    const boxes = await screen.findAllByTestId('bbox')
    expect(boxes.map((b) => b.textContent)).toEqual(['#1 I.423', '#2 P.131a'])
    expect(parseFloat(boxes[0].style.left)).toBeCloseTo((340.8 / 960) * 100, 3)
    expect(parseFloat(boxes[0].style.top)).toBeCloseTo((233.32 / 639) * 100, 3)
  })

  it('bấm một mục để xem lại; không có biển -> banner trung tính, không có bảng', async () => {
    renderPage(createMemoryStore([older, demo]))
    const [, second] = await items()
    const open = () => within(second).getByRole('button', { name: /^Không ảnh|^duong-trong\.jpg/ }) // nút chọn, không phải nút Xoá
    fireEvent.click(open())
    expect(open().getAttribute('aria-current')).toBe('true')
    expect(within(detail()).getByText('Không phát hiện biển báo')).toBeTruthy()
    expect(within(detail()).queryByRole('table')).toBeNull()
  })

  it('tải lại trang (mount lại, ?id=) vẫn thấy kết quả cũ đã chọn', async () => {
    const store = createMemoryStore([older, demo])
    const { unmount } = renderPage(store)
    await items()
    unmount()
    renderPage(store, '/history?id=older')
    await items()
    expect(within(detail()).getByText('duong-trong.jpg')).toBeTruthy()
  })

  it('?id không còn tồn tại -> báo mục không còn', async () => {
    renderPage(createMemoryStore([demo]), '/history?id=da-xoa')
    expect(await screen.findByText('Mục này không còn trong lịch sử.')).toBeTruthy()
  })

  it('xoá từng mục', async () => {
    const store = createMemoryStore([older, demo])
    renderPage(store)
    const [first] = await items()
    fireEvent.click(within(first).getByRole('button', { name: /^Xoá anh-1-5139\.jpg lúc/ }))
    await waitFor(async () => expect(await items()).toHaveLength(1))
    expect(store.values.map((v) => (v as { id: string }).id)).toEqual(['older'])
    expect(within(detail()).getByText('duong-trong.jpg')).toBeTruthy()
  })

  it('xoá tất cả cần xác nhận; Huỷ thì giữ nguyên', async () => {
    const store = createMemoryStore([older, demo])
    renderPage(store)
    await items()
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tất cả' }))
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    expect(store.values).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Xoá tất cả' }))
    expect(screen.getByRole('group', { name: 'Xác nhận xoá tất cả' }).textContent).toContain('2 mục')
    fireEvent.click(screen.getByRole('button', { name: 'Xoá hết' }))
    expect(await screen.findByText(/Chưa có lịch sử/)).toBeTruthy()
    expect(store.values).toEqual([])
    // Chỉ còn một khung trạng thái trống, không còn khung "Kết quả đã lưu"
    expect(screen.queryByRole('heading', { name: 'Kết quả đã lưu' })).toBeNull()
  })

  it('dữ liệu lưu bị hỏng: chỉ hiện mục hợp lệ, trang không sập', async () => {
    renderPage(createMemoryStore([null, 'rác', { id: 'x', v: 1 }, { ...demo, signs: 'hỏng', image: 42 }]))
    const [only] = await items()
    expect(only.textContent).toContain('Không phát hiện biển')
    expect(within(detail()).getByText(/Không lưu được ảnh/)).toBeTruthy()
  })

  it('không đọc được IndexedDB -> thông báo lỗi', async () => {
    renderPage({ ...createMemoryStore(), getAll: async () => { throw new Error('blocked') } })
    expect((await screen.findByRole('alert')).textContent).toContain('Không đọc được lịch sử')
  })

  it('trình duyệt không có IndexedDB -> thông báo, không sập', () => {
    renderPage(null)
    expect(screen.getByRole('alert').textContent).toContain('không thể lưu lịch sử')
  })

  it('xoá lỗi -> báo lỗi, danh sách vẫn còn', async () => {
    const store = createMemoryStore([demo])
    store.delete = vi.fn(async () => { throw new Error('locked') })
    renderPage(store)
    const [first] = await items()
    fireEvent.click(within(first).getByRole('button', { name: /^Xoá / }))
    expect((await screen.findByText('Không xoá được mục này. Vui lòng thử lại.')).getAttribute('role')).toBe('alert')
    expect(await items()).toHaveLength(1)
  })
})

describe('T10: không quay mãi, thử lại, nhiều tab', () => {
  it(`đọc treo quá ${LOAD_TIMEOUT_MS / 1000} giây -> lỗi thân thiện + nút Thử lại; thử lại thành công`, async () => {
    vi.useFakeTimers()
    const store = createMemoryStore([demo])
    const getAll = store.getAll
    store.getAll = vi.fn(() => new Promise<unknown[]>(() => {})) // lần đầu: không bao giờ trả lời
    renderPage(store)
    expect(screen.getByText('Đang tải lịch sử…')).toBeTruthy()
    await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS) })
    expect(screen.queryByText('Đang tải lịch sử…')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('quá thời gian chờ')
    vi.useRealTimers()

    store.getAll = getAll
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await items()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull()
  })

  it('bị tab khác chặn -> nói rõ cần đóng tab khác, có nút Thử lại', async () => {
    renderPage({ ...createMemoryStore(), getAll: async () => { throw new StorageBlockedError() } })
    expect((await screen.findByRole('alert')).textContent).toContain('đóng các tab khác')
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy()
  })

  it('không có IndexedDB -> không hiện nút Thử lại (thử lại cũng vô ích)', () => {
    renderPage(null)
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull()
  })

  it('nhiều tab: tab khác xoá -> tab này tự cập nhật', async () => {
    const store = createMemoryStore([older, demo])
    setHistoryStore(store)
    const tabA = render(<MemoryRouter initialEntries={['/history']}><HistoryPage /></MemoryRouter>)
    const tabB = render(<MemoryRouter initialEntries={['/history']}><HistoryPage /></MemoryRouter>)
    const listOf = (tab: typeof tabA) => within(tab.container).findByRole('list', { name: 'Danh sách lịch sử nhận diện' })
    expect(within(await listOf(tabB)).getAllByRole('listitem')).toHaveLength(2)

    fireEvent.click(within(await listOf(tabA)).getByRole('button', { name: /^Xoá anh-1-5139\.jpg/ }))
    await waitFor(async () => expect(within(await listOf(tabB)).getAllByRole('listitem')).toHaveLength(1))
  })

  it('nhiều tab: tab Nhận diện lưu kết quả mới -> tab Lịch sử tự hiện', async () => {
    const store = createMemoryStore([older])
    renderPage(store)
    expect(await items()).toHaveLength(1)
    const file = new File(['x'], 'moi.jpg', { type: 'image/jpeg' })
    const result = { filename: 'moi.jpg', inference_time_ms: 1, total_signs: 0, has_warning: false, highest_level: 0 as const, highest_level_name: '', signs: [] }
    function Saver() { useRecordHistory(file, result, store); return null }
    render(<Saver />)
    await waitFor(async () => expect(await items()).toHaveLength(2))
  })
})

describe('T10: menu', () => {
  it('menu có mục Lịch sử dẫn tới trang lịch sử', async () => {
    setHistoryStore(createMemoryStore())
    window.scrollTo = vi.fn() as typeof window.scrollTo
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'ok', model_loaded: true }))))
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' })
    fireEvent.click(within(nav).getByRole('link', { name: /Lịch sử/ }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lịch sử nhận diện')
  })
})
