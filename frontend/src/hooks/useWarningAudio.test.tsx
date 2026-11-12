import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sign } from '../api/types'
import { useWarningAudio } from './useWarningAudio'

const sign: Sign = { code: 'P.131a', sign_id: 1, name: 'Cấm đỗ xe', warning: 'Cấm đỗ xe',
  level: 2, level_name: 'Nguy hiểm', confidence: 0.99, det_confidence: 0.9, bbox: [1, 2, 3, 4], top5: [] }
let oscillator: { frequency: { value: number }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }
let audio: { state: string; currentTime: number; destination: object; resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>;
  createOscillator: ReturnType<typeof vi.fn>; createGain: ReturnType<typeof vi.fn> }
let synth: { getVoices: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }
beforeEach(() => {
  oscillator = { frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }
  audio = { state: 'running', currentTime: 0, destination: {}, resume: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined),
    createOscillator: vi.fn(() => oscillator), createGain: vi.fn(() => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() })) }
  vi.stubGlobal('AudioContext', class { constructor() { return audio } })
  synth = { getVoices: vi.fn(() => []), speak: vi.fn(), cancel: vi.fn() }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('warning audio', () => {
  it('plays a real tone path without requiring a Vietnamese voice', async () => {
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.unlock() })
    act(() => { result.current.announce([sign]); result.current.announce([sign]) })
    expect(oscillator.start).toHaveBeenCalledTimes(1)
    expect(oscillator.frequency.value).toBe(880)
    expect(synth.speak).not.toHaveBeenCalled()
    expect(result.current.notice).toContain('dùng tiếng báo')
  })
  it('uses a Vietnamese voice when available and cancels the old queue', async () => {
    const voice = { lang: 'vi-VN', name: 'Vietnamese' }
    synth.getVoices.mockReturnValue([voice])
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    expect(synth.speak.mock.calls[0][0]).toMatchObject({ lang: 'vi-VN', voice, text: 'Chú ý biển báo giao thông.' })
    expect(synth.cancel).toHaveBeenCalled()
  })
  it('muting cancels audio immediately and suppresses new alerts', async () => {
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    act(() => result.current.toggle())
    const count = oscillator.start.mock.calls.length
    act(() => { result.current.announce([sign]); result.current.announce([sign]) })
    expect(result.current.enabled).toBe(false)
    expect(oscillator.start).toHaveBeenCalledTimes(count)
    expect(synth.cancel).toHaveBeenCalled()
  })
  it('empty detections stop speech and unmount closes the audio device', async () => {
    const { result, unmount } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    synth.cancel.mockClear()
    act(() => result.current.announce([]))
    expect(synth.cancel).toHaveBeenCalledTimes(1)
    unmount()
    expect(audio.close).toHaveBeenCalledTimes(1)
  })
  it('reports blocked audio without claiming to have played it', async () => {
    audio.state = 'suspended'
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    expect(result.current.notice).toContain('bị chặn')
    expect(oscillator.start).not.toHaveBeenCalled()
  })
})
