import { describe, expect, it } from 'vitest'
import type { Sign } from '../api/types'
import { CameraWarningGate, reliableSigns } from './cameraWarnings'

const sign = (code = 'P.131a', level: Sign['level'] = 2, confidence = 0.99): Sign => ({
  code, level, confidence, sign_id: 1, det_confidence: 0.8, name: code, warning: code,
  level_name: '', bbox: [10, 20, 30, 40], top5: [],
})

describe('webcam warning stability', () => {
  it('requires two consecutive observations, keyed by code rather than frame ID', () => {
    const gate = new CameraWarningGate()
    expect(gate.next([sign()], 0)).toBeNull()
    expect(gate.next([{ ...sign(), sign_id: 9 }], 500)?.code).toBe('P.131a')
  })
  it('filters weak classifier/detector results and NaN', () => {
    expect(reliableSigns([sign(), sign('X', 2, 0.5), { ...sign(), det_confidence: 0.2 }, sign('Y', 2, NaN)]))
      .toEqual([sign()])
  })
  it('suppresses repeated warnings for five seconds', () => {
    const gate = new CameraWarningGate()
    gate.next([sign()], 0)
    expect(gate.next([sign()], 500)).not.toBeNull()
    expect(gate.next([sign()], 3000)).toBeNull()
    expect(gate.next([sign()], 5499)).toBeNull()
    expect(gate.next([sign()], 5500)).not.toBeNull()
  })
  it('prioritizes danger over caution and does not alternate downwards', () => {
    const gate = new CameraWarningGate()
    const signs = [sign('I.423', 1), sign()]
    gate.next(signs, 0)
    expect(gate.next(signs, 500)?.code).toBe('P.131a')
    expect(gate.next(signs, 1000)).toBeNull()
  })
  it('empty frame, long gaps and reset require fresh confirmation', () => {
    const gate = new CameraWarningGate()
    gate.next([sign()], 0)
    gate.next([], 500)
    expect(gate.next([sign()], 1000)).toBeNull()
    expect(gate.next([sign()], 6000)).toBeNull()
    gate.reset()
    expect(gate.next([sign()], 6500)).toBeNull()
  })
  it('does not count duplicate detections in one frame as two observations', () => {
    expect(new CameraWarningGate().next([sign(), sign()], 0)).toBeNull()
  })
})
