import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Sign } from '../api/types'
import { ResultsTable } from './ResultsTable'
import { WarningBanner } from './WarningBanner'

const sign = (sign_id: number, code: string, level: Sign['level'], extra: Partial<Sign> = {}): Sign => ({
  sign_id, code, name: `Tên ${code}`, warning: `Cảnh báo ${code}`, level,
  level_name: ['Thông tin', 'Chú ý', 'Nguy hiểm'][level], confidence: 0.9, det_confidence: 0.8,
  bbox: [0, 0, 1, 1], top5: [], ...extra,
})
// Response thật của backend cho backend/tests/anh-1-5139.jpg
const DEMO_SIGNS = [
  sign(1, 'I.423', 1, { name: 'Người đi bộ sang ngang', warning: 'Chú ý người đi bộ sang đường', confidence: 1, det_confidence: 0.8235 }),
  sign(2, 'P.131a', 2, { name: 'Cấm đỗ xe', warning: 'Cấm đỗ xe', confidence: 0.9984, det_confidence: 0.8035 }),
]
const banner = (container: HTMLElement) => container.querySelector<HTMLElement>('.alert-banner')!

afterEach(cleanup)

describe('T8: WarningBanner', () => {
  it('ảnh demo: banner đỏ Nguy hiểm, nêu biển P.131a và đếm theo mức', () => {
    const { container } = render(<WarningBanner signs={DEMO_SIGNS} />)
    expect(banner(container).dataset.level).toBe('2')
    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('Cảnh báo: Nguy hiểm')).toBeTruthy()
    expect(alert.textContent).toContain('P.131a Cấm đỗ xe')
    expect(alert.textContent).not.toContain('I.423') // chỉ nêu biển ở mức cao nhất
    expect(alert.textContent).toContain('2 biển báo · 1 Nguy hiểm · 1 Chú ý')
  })

  it('mức cao nhất là Chú ý -> banner cam', () => {
    const { container } = render(<WarningBanner signs={[sign(1, 'W.245a', 1), sign(2, 'I.408', 0)]} />)
    expect(banner(container).dataset.level).toBe('1')
    expect(screen.getByRole('alert').textContent).toContain('Cảnh báo: Chú ý')
  })

  it('chỉ có biển Thông tin -> banner xanh, không dùng role alert', () => {
    const { container } = render(<WarningBanner signs={[sign(1, 'I.408', 0)]} />)
    expect(banner(container).dataset.level).toBe('0')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(banner(container).textContent).toContain('Thông tin')
  })

  it('không phát hiện biển nào -> banner trung tính', () => {
    const { container } = render(<WarningBanner signs={[]} />)
    expect(banner(container).dataset.level).toBe('none')
    expect(screen.getByText('Không phát hiện biển báo')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('T8: ResultsTable', () => {
  it('ảnh demo: 2 dòng, Nguy hiểm xếp trước, đủ mã/tên/cảnh báo/mức/độ tin cậy', () => {
    render(<ResultsTable signs={DEMO_SIGNS} />)
    const rows = within(screen.getByRole('table')).getAllByRole<HTMLTableRowElement>('row').slice(1)
    expect(rows).toHaveLength(2)
    const [first, second] = rows
    expect(first.dataset.level).toBe('2')
    expect(within(first).getByText('P.131a')).toBeTruthy()
    expect(within(first).getByText('Nguy hiểm').className).toBe('level level-2')
    expect(within(first).getByText('99.8%')).toBeTruthy()
    expect(within(first).getByText('Phát hiện: 80.3%')).toBeTruthy()
    expect(second.dataset.level).toBe('1')
    expect(within(second).getByText('I.423')).toBeTruthy()
    expect(within(second).getByText('Người đi bộ sang ngang')).toBeTruthy()
    expect(within(second).getByText('Chú ý người đi bộ sang đường')).toBeTruthy()
    expect(within(second).getByText('Chú ý').className).toBe('level level-1')
    expect(within(second).getByText('100.0%')).toBeTruthy()
  })

  it('cột # khớp số trên nhãn khung ảnh (sign_id)', () => {
    render(<ResultsTable signs={DEMO_SIGNS} />)
    const rows = within(screen.getByRole('table')).getAllByRole<HTMLTableRowElement>('row').slice(1)
    expect(rows.map((r) => r.cells[0].textContent)).toEqual(['2', '1'])
  })

  it('thiếu level_name / det_confidence vẫn hiển thị được', () => {
    const partial = { ...sign(1, 'I.408', 0), level_name: '', det_confidence: undefined } as unknown as Sign
    render(<ResultsTable signs={[partial]} />)
    expect(screen.getByText('Thông tin').className).toBe('level level-0')
    expect(screen.queryByText(/Phát hiện:/)).toBeNull()
  })

  it('không có biển -> không vẽ bảng, có thông báo trống', () => {
    render(<ResultsTable signs={[]} />)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText(/không có biển báo nào/)).toBeTruthy()
  })
})
