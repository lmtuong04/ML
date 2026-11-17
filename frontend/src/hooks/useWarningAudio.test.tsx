import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sign } from '../api/types'
import { useWarningAudio } from './useWarningAudio'

const sign: Sign = { code: 'P.131a', sign_id: 1, name: 'Cấm đỗ xe', warning: 'Cấm đỗ xe', advice: 'Không đỗ xe',
  level: 2, level_name: 'Nguy hiểm', confidence: 0.99, det_confidence: 0.9, bbox: [1, 2, 3, 4], top5: [] }
let oscillator: { frequency: { value: number }; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }
let audio: { state: string; currentTime: number; destination: object; resume: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn>;
  createOscillator: ReturnType<typeof vi.fn>; createGain: ReturnType<typeof vi.fn>;
  decodeAudioData: ReturnType<typeof vi.fn>; createBufferSource: ReturnType<typeof vi.fn> }
let source: { buffer: unknown; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }
let fetchMock: ReturnType<typeof vi.fn>
let synth: { getVoices: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }
beforeEach(() => {
  oscillator = { frequency: { value: 0 }, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }
  audio = { state: 'running', currentTime: 0, destination: {}, resume: vi.fn().mockResolvedValue(undefined), close: vi.fn().mockResolvedValue(undefined),
    createOscillator: vi.fn(() => oscillator), createGain: vi.fn(() => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() })),
    decodeAudioData: vi.fn().mockResolvedValue({ duration: 2 }), createBufferSource: vi.fn(() => source) }
  source = { buffer: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }
  fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([82, 73, 70, 70]), { headers: { 'Content-Type': 'audio/wav' } }))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('AudioContext', class { constructor() { return audio } })
  synth = { getVoices: vi.fn(() => []), speak: vi.fn(), cancel: vi.fn() }
  vi.stubGlobal('speechSynthesis', synth)
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe('warning audio', () => {
  it('without a Vietnamese browser voice: plays the tone, then the server voice from GET /tts', async () => {
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.unlock() })
    expect(result.current.notice).toContain('giọng đọc của hệ thống')
    await act(async () => { result.current.announce([sign]); result.current.announce([sign]) })
    expect(oscillator.start).toHaveBeenCalledTimes(1)
    expect(oscillator.frequency.value).toBe(880)
    expect(synth.speak).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/tts?text=${encodeURIComponent('Cấm đỗ xe. Không đỗ xe.')}`)
    expect(source.start).toHaveBeenCalledTimes(1)
  })
  it('server voice unavailable: keeps the tone and says why', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ detail: 'no voice' }), { status: 503 }))
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    expect(oscillator.start).toHaveBeenCalledTimes(1)
    expect(source.start).not.toHaveBeenCalled()
    expect(result.current.notice).toContain('Hiện chưa có giọng đọc tiếng Việt')
  })
  it('a new sign during speech waits in the queue and is read right after', async () => {
    const other: Sign = { ...sign, code: 'P.123a', sign_id: 2, name: 'Cấm rẽ trái', advice: 'Không rẽ trái', bbox: [100, 2, 130, 30] }
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.unlock() })
    await act(async () => { result.current.announce([sign]) })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => { result.current.announce([sign, other]) }) // đang đọc: P.123a cùng mức -> chờ
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => { source.onended?.() }) // đọc xong câu đầu
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toBe(`/api/tts?text=${encodeURIComponent('Cấm rẽ trái. Không rẽ trái.')}`)
  })
  it('cancel stops the server voice that is playing', async () => {
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    expect(source.start).toHaveBeenCalledTimes(1)
    act(() => result.current.cancel())
    expect(source.stop).toHaveBeenCalled()
  })
  it('uses a Vietnamese voice when available and cancels the old queue', async () => {
    const voice = { lang: 'vi-VN', name: 'Vietnamese' }
    synth.getVoices.mockReturnValue([voice])
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.test() })
    expect(synth.speak.mock.calls[0][0]).toMatchObject({ lang: 'vi-VN', voice, text: 'Chú ý biển báo giao thông.' })
    expect(synth.cancel).toHaveBeenCalled()
  })
  it('announces signs as "Phía trước có biển ..." with the preferred natural voice', async () => {
    const natural = { lang: 'vi-VN', name: 'Microsoft HoaiMy Online (Natural) - Vietnamese (Vietnam)' }
    synth.getVoices.mockReturnValue([{ lang: 'en-US', name: 'English' }, { lang: 'vi-VN', name: 'Microsoft An' }, natural])
    const { result } = renderHook(useWarningAudio)
    await act(async () => { await result.current.unlock() })
    act(() => { result.current.announce([sign]); result.current.announce([sign]) })
    expect(synth.speak.mock.calls[0][0]).toMatchObject({ voice: natural, text: 'Cấm đỗ xe. Không đỗ xe.' })
    expect(result.current.notice).toContain('HoaiMy')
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
  it('a missed frame neither cuts the speech nor makes the sign be read again; unmount closes audio', async () => {
    const { result, unmount } = renderHook(useWarningAudio)
    await act(async () => { await result.current.unlock() })
    await act(async () => { result.current.announce([sign]); result.current.announce([sign]) })
    expect(source.start).toHaveBeenCalledTimes(1)
    await act(async () => {
      result.current.announce([])
      result.current.announce([sign])
      result.current.announce([sign])
    })
    expect(source.stop).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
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
