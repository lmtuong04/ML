import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { predict } from '../api/client'
import type { PredictResponse } from '../api/types'
import { CAMERA_REQUEST_TIMEOUT_MS, CAMERA_RESULT_TTL_MS, useCameraPrediction } from './useCameraPrediction'

vi.mock('../api/client', async (importOriginal) => ({ ...await importOriginal<object>(), predict: vi.fn() }))
const prediction: PredictResponse = {
  filename: 'webcam.jpg', inference_time_ms: 100, total_signs: 1, has_warning: true,
  highest_level: 2, highest_level_name: 'Nguy hiểm',
  signs: [{ sign_id: 1, code: 'P.131a', name: 'Cấm đỗ xe', warning: 'Cấm đỗ xe', level: 2,
    level_name: 'Nguy hiểm', confidence: 0.99, det_confidence: 0.8, bbox: [10, 20, 30, 40], top5: [] }],
}
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => { resolve = r })
  return { promise, resolve }
}
let track: { stop: ReturnType<typeof vi.fn>; onended: (() => void) | null }
let media: MediaStream
let getUserMedia: ReturnType<typeof vi.fn>
let drawImage: ReturnType<typeof vi.fn>
function setup() {
  const onSigns = vi.fn(), onClear = vi.fn()
  const hook = renderHook(() => useCameraPrediction(onSigns, onClear))
  const video = { srcObject: null, play: vi.fn().mockResolvedValue(undefined), readyState: 4, videoWidth: 1280, videoHeight: 720 }
  hook.result.current.videoRef.current = video as unknown as HTMLVideoElement
  return { ...hook, video, onSigns, onClear }
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('isSecureContext', true)
  track = { stop: vi.fn(), onended: null }
  media = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream
  getUserMedia = vi.fn().mockResolvedValue(media)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => cb(new Blob(['frame'], { type: 'image/jpeg' })))
  vi.mocked(predict).mockReset().mockResolvedValue(prediction)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('webcam request lifecycle', () => {
  it('captures the webcam, sends JPEG and displays the corresponding frame/result', async () => {
    const { result, video, onSigns } = setup()
    await act(async () => { await result.current.start() })
    expect(result.current.status).toBe('running')
    expect(video.srcObject).toBe(media)
    expect(getUserMedia.mock.calls[0][0].audio).toBe(false)
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 960, 540)
    expect(vi.mocked(predict).mock.calls[0][0].type).toBe('image/jpeg')
    expect(result.current.result?.prediction.signs[0].code).toBe('P.131a')
    expect(onSigns).toHaveBeenCalledWith(prediction.signs)
  })
  it('never overlaps frame requests; next frame starts only after the response', async () => {
    const pending = deferred<PredictResponse>()
    vi.mocked(predict).mockReturnValueOnce(pending.promise)
    const { result } = setup()
    await act(async () => { await result.current.start() })
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(predict).toHaveBeenCalledTimes(1)
    await act(async () => { pending.resolve(prediction) })
    await act(async () => { await vi.advanceTimersByTimeAsync(250) })
    expect(predict).toHaveBeenCalledTimes(2)
  })
  it('stopping aborts request, releases webcam, and ignores late response', async () => {
    const pending = deferred<PredictResponse>()
    vi.mocked(predict).mockReturnValueOnce(pending.promise)
    const { result, video, onSigns } = setup()
    await act(async () => { await result.current.start() })
    const signal = vi.mocked(predict).mock.calls[0][1]!
    act(() => result.current.stop())
    await act(async () => { pending.resolve(prediction); await vi.advanceTimersByTimeAsync(1000) })
    expect(signal.aborted).toBe(true)
    expect(track.stop).toHaveBeenCalled()
    expect(video.srcObject).toBeNull()
    expect(result.current.result).toBeNull()
    expect(onSigns).not.toHaveBeenCalled()
    expect(predict).toHaveBeenCalledTimes(1)
  })
  it('stops a stream whose permission is granted after unmount', async () => {
    const permission = deferred<MediaStream>()
    getUserMedia.mockReturnValue(permission.promise)
    const { result, unmount } = setup()
    let start!: Promise<void>
    act(() => { start = result.current.start() })
    unmount()
    await act(async () => { permission.resolve(media); await start })
    expect(track.stop).toHaveBeenCalledTimes(1)
    expect(predict).not.toHaveBeenCalled()
  })
  it('permission denied gives an actionable error', async () => {
    getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    const { result } = setup()
    await act(async () => { await result.current.start() })
    expect(result.current.status).toBe('error')
    expect(result.current.message).toContain('cấp quyền')
  })
  it('insecure origins cannot open a camera', async () => {
    vi.stubGlobal('isSecureContext', false)
    const { result } = setup()
    await act(async () => { await result.current.start() })
    expect(result.current.message).toContain('HTTPS')
    expect(getUserMedia).not.toHaveBeenCalled()
  })
  it('times out and stops without scheduling more requests', async () => {
    vi.mocked(predict).mockReturnValue(new Promise(() => {}))
    const { result } = setup()
    await act(async () => { await result.current.start() })
    await act(async () => { await vi.advanceTimersByTimeAsync(CAMERA_REQUEST_TIMEOUT_MS + 1000) })
    expect(result.current.status).toBe('error')
    expect(track.stop).toHaveBeenCalled()
    expect(predict).toHaveBeenCalledTimes(1)
  })
  it('expires old results while waiting for a slow next frame', async () => {
    vi.mocked(predict).mockResolvedValueOnce(prediction).mockReturnValue(new Promise(() => {}))
    const { result } = setup()
    await act(async () => { await result.current.start() })
    expect(result.current.result).not.toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(CAMERA_RESULT_TTL_MS) })
    expect(result.current.result).toBeNull()
  })
  it('API failure releases the camera and clears old detections', async () => {
    vi.mocked(predict).mockRejectedValue(new Error('Server lỗi'))
    const { result } = setup()
    await act(async () => { await result.current.start() })
    expect(result.current.status).toBe('error')
    expect(result.current.message).toContain('Server lỗi')
    expect(track.stop).toHaveBeenCalled()
  })
  it('camera disconnect and hidden tab stop capture', async () => {
    const { result } = setup()
    await act(async () => { await result.current.start() })
    act(() => track.onended?.())
    expect(result.current.status).toBe('error')
    await act(async () => { await result.current.start() })
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    expect(result.current.status).toBe('idle')
    expect(result.current.result).toBeNull()
  })
  it('late old responses cannot overwrite or cancel a restarted session', async () => {
    const old = deferred<PredictResponse>(), current = deferred<PredictResponse>()
    vi.mocked(predict).mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    const { result } = setup()
    await act(async () => { await result.current.start() })
    act(() => result.current.stop())
    await act(async () => { await result.current.start() })
    await act(async () => { old.resolve(prediction) })
    expect(result.current.result).toBeNull()
    expect(result.current.processing).toBe(true)
    await act(async () => { await vi.advanceTimersByTimeAsync(CAMERA_REQUEST_TIMEOUT_MS) })
    expect(result.current.status).toBe('error')
  })
})
