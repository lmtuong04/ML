import { describe, expect, it } from 'vitest'
import type { Sign } from '../api/types'
import { fitWithin } from '../utils/thumbnail'
import { parseRecord, parseSign, sortNewestFirst, toThumbnailSpace } from './record'
import { sign, validRecord } from './testFixtures'

describe('parseRecord: dữ liệu đọc từ trình duyệt', () => {
  it('bản ghi hợp lệ giữ nguyên nội dung', () => {
    const record = validRecord()
    const parsed = parseRecord(record)!
    expect(parsed.id).toBe('a')
    expect(parsed.signs.map((s) => s.code)).toEqual(['I.423', 'P.131a'])
    expect(parsed.highestLevel).toBe(2)
    expect(parsed.image?.width).toBe(960)
  })

  it.each([
    ['null', null],
    ['chuỗi JSON hỏng', '{"v":1,'],
    ['số', 42],
    ['mảng', []],
    ['sai phiên bản', { ...validRecord(), v: 2 }],
    ['thiếu id', { ...validRecord(), id: undefined }],
    ['id rỗng', { ...validRecord(), id: '' }],
    ['thời gian không phải số', { ...validRecord(), createdAt: 'hôm qua' }],
    ['thời gian NaN', { ...validRecord(), createdAt: Number.NaN }],
  ])('%s -> null (bỏ bản ghi)', (_, value) => {
    expect(parseRecord(value)).toBeNull()
  })

  it('trường phụ hỏng được sửa về mặc định, không làm hỏng cả bản ghi', () => {
    const parsed = parseRecord({
      ...validRecord(), fileName: 123, fileSize: 'lớn', inferenceMs: null,
      highestLevel: 0, totalSigns: 99, // trường tổng hợp sai: tính lại từ signs
      signs: [sign(1, 'P.102', 2, [0, 0, 5, 5]), { code: '' }, 'rác', null],
      image: { blob: 'không phải blob', width: 10, height: 10 },
    })!
    expect(parsed.fileName).toBe('ảnh không tên')
    expect(parsed.fileSize).toBe(0)
    expect(parsed.inferenceMs).toBe(0)
    expect(parsed.signs.map((s) => s.code)).toEqual(['P.102'])
    expect(parsed.totalSigns).toBe(1)
    expect(parsed.highestLevel).toBe(2)
    expect(parsed.image).toBeNull()
  })

  it('signs không phải mảng -> coi như không có biển', () => {
    const parsed = parseRecord({ ...validRecord(), signs: 'x' })!
    expect(parsed.signs).toEqual([])
    expect(parsed.highestLevel).toBeNull()
  })

  it.each([
    ['blob rỗng', { blob: new Blob([]), width: 10, height: 10 }],
    ['kích thước 0', { blob: new Blob(['x']), width: 0, height: 10 }],
    ['thiếu kích thước', { blob: new Blob(['x']) }],
  ])('ảnh hỏng (%s) -> image null', (_, image) => {
    expect(parseRecord({ ...validRecord(), image })!.image).toBeNull()
  })
})

describe('parseSign', () => {
  it('điền mặc định khi thiếu trường; bbox hỏng thành khung rỗng (không vẽ)', () => {
    const s = parseSign({ code: 'W.201a', level: 7, bbox: [1, 2, 'x', 4], advice: 'Giảm tốc độ' }, 2)!
    expect(s).toMatchObject({ sign_id: 3, code: 'W.201a', name: 'W.201a', level: 2, bbox: [0, 0, 0, 0], advice: 'Giảm tốc độ', top5: [] })
  })
})

describe('sortNewestFirst', () => {
  it('mới nhất lên đầu', () => {
    const list = [validRecord({ id: 'a', createdAt: 1 }), validRecord({ id: 'b', createdAt: 3 }), validRecord({ id: 'c', createdAt: 2 })]
    expect(sortNewestFirst(list).map((r) => r.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('toThumbnailSpace: bbox backend -> ảnh thu nhỏ', () => {
  it('ảnh ngang 2000x1331 thu về 960x639: bbox co theo tỉ lệ', () => {
    const [s] = toThumbnailSpace([sign(1, 'I.423', 1, [710, 486, 807, 587])], 1, 2000, 1331, 960, 639)
    expect(s.bbox[0]).toBeCloseTo(710 * 0.48, 1)
    expect(s.bbox[1]).toBeCloseTo(486 * (639 / 1331), 1)
    expect(s.bbox[2]).toBeCloseTo(807 * 0.48, 1)
    expect(s.bbox[3]).toBeCloseTo(587 * (639 / 1331), 1)
  })

  it('JPEG xoay EXIF 6: bbox thô được xoay rồi mới thu nhỏ', () => {
    // Pixel thô 2000x1331, hiển thị dọc 1331x2000, ảnh thu nhỏ 639x960
    const [s] = toThumbnailSpace([sign(1, 'I.423', 1, [710, 486, 807, 587])], 6, 1331, 2000, 639, 960)
    const k = 639 / 1331
    expect(s.bbox[0]).toBeCloseTo((1331 - 587) * k, 1)
    expect(s.bbox[1]).toBeCloseTo(710 * (960 / 2000), 1)
    expect(s.bbox[2]).toBeCloseTo((1331 - 486) * k, 1)
    expect(s.bbox[3]).toBeCloseTo(807 * (960 / 2000), 1)
  })

  it('bbox hỏng giữ nguyên để overlay tự bỏ qua', () => {
    const broken = { ...sign(1, 'X', 0, [0, 0, 1, 1]), bbox: undefined } as unknown as Sign
    expect(toThumbnailSpace([broken], 1, 100, 100, 50, 50)[0]).toBe(broken)
  })
})

describe('fitWithin', () => {
  it('giữ tỉ lệ, cạnh dài ≤ 960, không phóng to ảnh nhỏ', () => {
    expect(fitWithin(2000, 1331, 960)).toEqual({ width: 960, height: 639 })
    expect(fitWithin(800, 1331, 960)).toEqual({ width: 577, height: 960 })
    expect(fitWithin(220, 229, 960)).toEqual({ width: 220, height: 229 })
  })
})
