import { describe, expect, it } from 'vitest'
import type { Sign } from '../api/types'
import { CameraWarningGate, QUEUE_MAX_AGE_MS, reliableSigns, spokenWarning, spokenWarnings, WarningQueue } from './cameraWarnings'

/** Mặc định: đủ tin cậy để hiển thị nhưng CHƯA đủ chắc để đọc ngay ở frame đầu */
const sign = (code = 'P.131a', level: Sign['level'] = 2, confidence = 0.7): Sign => ({
  code, level, confidence, sign_id: 1, det_confidence: 0.8, name: code, warning: code,
  level_name: '', bbox: [10, 20, 30, 40], top5: [],
})
const at = (s: Sign, x: number): Sign => ({ ...s, bbox: [x, 20, x + 20, 40] })

describe('webcam warning stability', () => {
  it('requires two consecutive observations, keyed by code rather than frame ID', () => {
    const gate = new CameraWarningGate()
    expect(gate.next([sign()], 0)).toEqual([])
    expect(gate.next([{ ...sign(), sign_id: 9 }], 500).map((s) => s.code)).toEqual(['P.131a'])
  })
  it('a confident sign is taken on its first frame (signs pass by in 1-2 s)', () => {
    expect(new CameraWarningGate().next([sign('P.123a', 2, 0.95)], 0).map((s) => s.code)).toEqual(['P.123a'])
    expect(new CameraWarningGate().next([{ ...sign('P.123a', 2, 0.95), det_confidence: 0.4 }], 0)).toEqual([])
  })
  it('filters weak classifier/detector results and NaN', () => {
    expect(reliableSigns([sign(), sign('X', 2, 0.5), { ...sign(), det_confidence: 0.2 }, sign('Y', 2, NaN)]))
      .toEqual([sign()])
  })
  it('reads a sign once while it stays in view, again only after it was gone 5 s', () => {
    const gate = new CameraWarningGate()
    gate.next([sign()], 0)
    expect(gate.next([sign()], 500)).toHaveLength(1)
    for (let t = 1000; t <= 20_000; t += 500) expect(gate.next([sign()], t)).toEqual([])
    gate.next([], 20_500) // thấy lần cuối lúc 20 s
    gate.next([sign()], 24_500) // vắng 4,5 s: vẫn nhớ
    expect(gate.next([sign()], 25_000)).toEqual([])
    gate.next([], 25_500) // thấy lần cuối lúc 25 s
    gate.next([sign()], 30_000) // vắng 5 s: quên, cần xác nhận lại 1 frame
    expect(gate.next([sign()], 30_500)).toHaveLength(1)
  })
  it('a different code on the same box is the same sign re-classified, not read again', () => {
    const gate = new CameraWarningGate()
    gate.next([sign()], 0)
    expect(gate.next([sign()], 500)).toHaveLength(1)
    const flicker = { ...sign('P.130', 2), bbox: [11, 21, 31, 41] as Sign['bbox'] }
    gate.next([flicker], 1000)
    expect(gate.next([flicker], 1500)).toEqual([])
    const elsewhere = { ...sign('P.123a', 2), bbox: [200, 20, 230, 50] as Sign['bbox'] }
    gate.next([flicker, elsewhere], 2000)
    expect(gate.next([flicker, elsewhere], 2500).map((s) => s.code)).toEqual(['P.123a'])
  })
  it('returns every new sign together, danger first, each code once', () => {
    const gate = new CameraWarningGate()
    const signs = [sign('I.423', 1), sign(), sign('P.123a', 2), { ...sign(), sign_id: 4 }]
    gate.next(signs, 0)
    expect(gate.next(signs, 500).map((s) => s.code)).toEqual(['P.131a', 'P.123a', 'I.423'])
    expect(gate.next(signs, 1000)).toEqual([])
  })
  it('empty frame, long gaps and reset require fresh confirmation', () => {
    const gate = new CameraWarningGate()
    gate.next([sign()], 0)
    gate.next([], 500)
    expect(gate.next([sign()], 1000)).toEqual([])
    expect(gate.next([sign()], 6000)).toEqual([])
    gate.reset()
    expect(gate.next([sign()], 6500)).toEqual([])
  })
  it('does not count duplicate detections in one frame as two observations', () => {
    expect(new CameraWarningGate().next([sign(), sign()], 0)).toEqual([])
  })
})

describe('warning queue', () => {
  it('danger first, then in order of appearance, at most three per sentence', () => {
    const q = new WarningQueue()
    q.push([at(sign('W.240', 1), 0), at(sign('P.127_50', 1), 50)], 0)
    q.push([at(sign('P.102', 2), 100), at(sign('W.240', 1), 0)], 500) // W.240 đã chờ: không thêm lần nữa
    q.push([sign('I.423', 1)], 600)
    expect(q.topLevel(700)).toBe(2)
    expect(q.take(700).map((s) => s.code)).toEqual(['P.102', 'W.240', 'P.127_50'])
    expect(q.take(700).map((s) => s.code)).toEqual(['I.423'])
    expect(q.take(700)).toEqual([])
    expect(q.topLevel(700)).toBeNull()
  })
  it('drops signs that waited too long (vehicle has passed), but keeps speed limits', () => {
    const q = new WarningQueue()
    q.push([sign('P.123a', 2), sign('P.127_50', 1)], 0)
    expect(q.take(QUEUE_MAX_AGE_MS).map((s) => s.code)).toEqual(['P.127_50'])
  })
})

describe('spoken warning text (short, ~2 s)', () => {
  const named = (code: string, level: Sign['level'], name: string, advice = '') => ({ ...sign(code, level), name, advice })
  it('one sign: name + first advice part, no units', () => {
    expect(spokenWarning(named('P.127_50', 1, 'Tốc độ tối đa 50 km/h', 'Giảm tốc độ, không chạy quá 50 km/h')))
      .toBe('Tốc độ tối đa 50. Giảm tốc độ.')
    expect(spokenWarning(named('P.123a', 2, 'Cấm rẽ trái'))).toBe('Cấm rẽ trái.')
    expect(spokenWarning(named('I.436', 1, 'Trạm CSGT', 'Chấp hành hiệu lệnh của cảnh sát giao thông')))
      .toBe('Trạm CSGT. Chấp hành hiệu lệnh của cảnh sát giao thông.')
  })
  it('several signs: names in one sentence, then the most important advice part', () => {
    expect(spokenWarnings([
      named('P.102', 2, 'Cấm đi ngược chiều', 'Không đi vào đường này, tìm đường khác'),
      named('W.224', 2, 'Người đi bộ cắt ngang', 'Giảm tốc độ, nhường đường cho người đi bộ'),
    ])).toBe('Cấm đi ngược chiều và người đi bộ cắt ngang. Không đi vào đường này.')
  })
  it('more than three names: the rest as "N biển khác"', () => {
    const signs = [named('P.110a', 2, 'Cấm xe đạp'), named('P.112', 2, 'Cấm người đi bộ'), named('P.128', 2, 'Cấm sử dụng còi'),
      named('W.240', 1, 'Đường hầm'), named('P.117', 2, 'Hạn chế chiều cao')]
    expect(spokenWarnings(signs)).toBe('Cấm xe đạp, cấm người đi bộ, cấm sử dụng còi và 2 biển khác.')
  })
})
