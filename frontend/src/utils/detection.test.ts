import { describe, expect, it } from 'vitest'
import type { Sign } from '../api/types'
import { bboxToPercent, combineAdvice, formatPercent, highestLevel, sortByLevel, toLevel, type PercentBox } from './detection'

const expectBox = (actual: PercentBox | null, expected: PercentBox) => {
  expect(actual).not.toBeNull()
  for (const key of ['left', 'top', 'width', 'height'] as const) expect(actual![key]).toBeCloseTo(expected[key], 6)
}

const sign = (sign_id: number, level: number): Sign => ({
  sign_id, code: `X.${sign_id}`, name: '', warning: '', level: level as Sign['level'], level_name: '',
  confidence: 1, det_confidence: 1, bbox: [0, 0, 1, 1], top5: [],
})

describe('bboxToPercent: pixel ảnh gốc -> % kích thước ảnh', () => {
  it('ảnh ngang: bbox thật của ảnh test anh-1-5139.jpg', () => {
    expectBox(bboxToPercent([710, 486, 807, 587], 1000, 800), {
      left: 71, top: 60.75, width: 9.7, height: 12.625,
    })
  })

  it('ảnh dọc: tỉ lệ theo đúng chiều của ảnh', () => {
    expectBox(bboxToPercent([60, 400, 240, 800], 600, 1600), { left: 10, top: 25, width: 30, height: 25 })
  })

  it('kết quả không phụ thuộc kích thước hiển thị: cùng ảnh luôn ra cùng %', () => {
    const box = bboxToPercent([100, 50, 300, 150], 400, 200)!
    // Ảnh hiển thị 400px hay 1200px thì khung đều nằm ở 25%..75% chiều ngang
    for (const shown of [400, 1200, 320]) {
      expect((box.left / 100) * shown).toBeCloseTo(shown * 0.25)
      expect(((box.left + box.width) / 100) * shown).toBeCloseTo(shown * 0.75)
    }
  })

  it('cắt toạ độ tràn ra ngoài ảnh và chấp nhận x1 > x2', () => {
    expectBox(bboxToPercent([-20, -10, 120, 60], 100, 50), { left: 0, top: 0, width: 100, height: 100 })
    expectBox(bboxToPercent([50, 40, 10, 0], 100, 100), { left: 10, top: 0, width: 40, height: 40 })
  })

  it.each([
    ['thiếu phần tử', [1, 2, 3]],
    ['không phải mảng', undefined],
    ['NaN', [0, 0, Number.NaN, 5]],
    ['diện tích 0', [5, 5, 5, 9]],
    ['nằm ngoài ảnh', [200, 200, 300, 300]],
  ])('bbox không hợp lệ (%s) -> null', (_, bbox) => {
    expect(bboxToPercent(bbox, 100, 100)).toBeNull()
  })

  it('chưa biết kích thước ảnh -> null', () => {
    expect(bboxToPercent([0, 0, 10, 10], 0, 0)).toBeNull()
  })
})

describe('mức cảnh báo', () => {
  it('highestLevel: null khi không có biển, ngược lại lấy mức cao nhất', () => {
    expect(highestLevel([])).toBeNull()
    expect(highestLevel([sign(1, 0)])).toBe(0)
    expect(highestLevel([sign(1, 1), sign(2, 2), sign(3, 0)])).toBe(2)
  })

  it('sortByLevel: Nguy hiểm trước, cùng mức giữ thứ tự sign_id, không đổi mảng gốc', () => {
    const input = [sign(1, 1), sign(2, 2), sign(3, 0), sign(4, 2)]
    expect(sortByLevel(input).map((s) => s.sign_id)).toEqual([2, 4, 1, 3])
    expect(input.map((s) => s.sign_id)).toEqual([1, 2, 3, 4])
  })

  it('toLevel ép giá trị lạ về 0..2', () => {
    expect([toLevel(-1), toLevel(0), toLevel(1), toLevel(2), toLevel(5), toLevel('x')]).toEqual([0, 0, 1, 2, 2, 0])
  })

  it('formatPercent giống định dạng T6', () => {
    expect(formatPercent(0.9984)).toBe('99.8%')
    expect(formatPercent(1)).toBe('100.0%')
  })
})

describe('combineAdvice', () => {
  const advised = (sign_id: number, level: number, advice: string): Sign => ({ ...sign(sign_id, level), advice })
  it('danger first, drops repeated parts, at most three parts', () => {
    expect(combineAdvice([
      advised(1, 1, 'Giảm tốc độ, nhường xe đi ngược chiều'),
      advised(2, 2, 'Không vượt'),
      advised(3, 1, 'Giảm tốc độ, không vượt, chú ý trẻ em'),
    ])).toBe('Không vượt, giảm tốc độ, nhường xe đi ngược chiều')
  })
  it('empty when no sign has advice', () => {
    expect(combineAdvice([sign(1, 0), advised(2, 0, '')])).toBe('')
  })
})
