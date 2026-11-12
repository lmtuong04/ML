import { useCallback, useEffect, useRef, useState } from 'react'
import { getSpeech } from '../api/client'
import type { Sign } from '../api/types'
import { CameraWarningGate, spokenWarnings, WarningQueue } from '../utils/cameraWarnings'
import { toLevel } from '../utils/detection'

/** Phòng khi trình duyệt không báo đọc xong: quá thời gian này coi như câu đã đọc xong */
const MAX_SPEECH_MS = 8_000

/** Giọng tiếng Việt tốt nhất của máy: ưu tiên giọng "Natural/Online" (vd Edge: HoaiMy, NamMinh). */
function vietnameseVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices().filter((v) => /^vi([_-]|$)/i.test(v.lang)) ?? []
  return voices.find((v) => /natural|online|neural/i.test(v.name)) ?? voices[0]
}

function voiceNotice(): string {
  const voice = vietnameseVoice()
  return voice
    ? `Đọc cảnh báo tiếng Việt (${voice.name}) và phát tiếng báo.`
    : 'Trình duyệt không có giọng tiếng Việt: đọc cảnh báo bằng giọng của server và phát tiếng báo.'
}

interface ServerSpeech {
  controller: AbortController
  source: AudioBufferSourceNode | null
}

/** AudioContext is unlocked only inside a user action (Start / Enable / Test). */
export function useWarningAudio() {
  const [enabled, setEnabled] = useState(true)
  const [notice, setNotice] = useState('Âm thanh sẽ được bật khi bạn bấm Bật camera.')
  const [lastWarning, setLastWarning] = useState('')
  const enabledRef = useRef(true)
  const context = useRef<AudioContext | null>(null)
  const oscillators = useRef(new Set<OscillatorNode>())
  const gate = useRef(new CameraWarningGate())
  const mounted = useRef(true)
  const revision = useRef(0)
  const serverSpeech = useRef<ServerSpeech | null>(null)
  /** Câu đang đọc: mức cảnh báo của nó, để biển ít nguy hiểm hơn không cắt ngang */
  const speaking = useRef<{ level: number, until: number } | null>(null)
  /** Biển mới chờ được nhắc: đọc lần lượt khi giọng đọc rảnh */
  const queue = useRef(new WarningQueue())
  /** Gọi khi đọc xong một câu để đọc tiếp hàng đợi (gán sau khi có speakNext) */
  const onIdle = useRef<() => void>(() => {})

  const stopServerSpeech = useCallback(() => {
    const current = serverSpeech.current
    serverSpeech.current = null
    current?.controller.abort()
    try { current?.source?.stop() } catch { /* already ended */ }
  }, [])

  const cancel = useCallback(() => {
    revision.current++
    gate.current.reset()
    queue.current.clear()
    window.speechSynthesis?.cancel()
    stopServerSpeech()
    speaking.current = null
    for (const oscillator of oscillators.current) {
      try { oscillator.stop() } catch { /* already ended */ }
    }
    oscillators.current.clear()
  }, [stopServerSpeech])

  /** Không có giọng tiếng Việt trong trình duyệt: lấy WAV từ GET /tts rồi phát qua AudioContext đã mở khoá. */
  const speakFromServer = useCallback(async (audio: AudioContext, text: string, done: () => void) => {
    stopServerSpeech()
    const token = revision.current
    const current: ServerSpeech = { controller: new AbortController(), source: null }
    serverSpeech.current = current
    try {
      const buffer = await audio.decodeAudioData(await getSpeech(text, current.controller.signal))
      if (!mounted.current || token !== revision.current || serverSpeech.current !== current) { done(); return }
      const source = audio.createBufferSource()
      source.buffer = buffer
      source.connect(audio.destination)
      source.onended = () => {
        done()
        source.disconnect()
        if (serverSpeech.current === current) serverSpeech.current = null
      }
      current.source = source
      source.start(audio.currentTime + 0.3) // sau tiếng báo
    } catch (error) {
      done()
      if (error instanceof DOMException && error.name === 'AbortError') return
      if (mounted.current && token === revision.current) {
        setNotice('Không lấy được giọng đọc từ server (cần piper-tts và model giọng); vẫn phát tiếng báo.')
      }
    }
  }, [stopServerSpeech])

  const unlock = useCallback(async () => {
    if (!enabledRef.current) return
    const token = revision.current
    try {
      if (!context.current || context.current.state === 'closed') context.current = new AudioContext()
      await context.current.resume()
      if (!mounted.current || token !== revision.current) return
      setNotice(voiceNotice())
    } catch {
      if (mounted.current && token === revision.current) setNotice('Không bật được âm thanh. Hãy kiểm tra quyền âm thanh và bấm Thử âm thanh.')
    }
  }, [])

  const play = useCallback((text: string, level: number) => {
    if (!enabledRef.current) return
    const audio = context.current
    if (!audio || audio.state !== 'running') {
      setNotice('Âm thanh đang bị chặn. Bấm Thử âm thanh để bật lại.')
      return
    }
    // Short tone works even on systems without a Vietnamese speech voice.
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.frequency.value = level === 2 ? 880 : level === 1 ? 660 : 440
    gain.gain.setValueAtTime(0.0001, audio.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.15, audio.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.32)
    oscillator.connect(gain)
    gain.connect(audio.destination)
    oscillators.current.add(oscillator)
    oscillator.onended = () => { oscillators.current.delete(oscillator); oscillator.disconnect(); gain.disconnect() }
    oscillator.start()
    oscillator.stop(audio.currentTime + 0.35)
    const turn = { level, until: performance.now() + MAX_SPEECH_MS }
    speaking.current = turn
    // Đọc xong (hoặc lỗi): giọng rảnh -> đọc tiếp biển đang chờ
    const done = () => {
      if (speaking.current !== turn) return
      speaking.current = null
      onIdle.current()
    }
    const synth = window.speechSynthesis
    const voice = vietnameseVoice()
    if (synth && voice && typeof SpeechSynthesisUtterance !== 'undefined') {
      synth.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'vi-VN'
      utterance.voice = voice
      utterance.rate = 1.1
      utterance.onend = done
      utterance.onerror = (event) => {
        done()
        if (mounted.current && !['canceled', 'interrupted'].includes(event.error)) {
          setNotice('Không đọc được giọng tiếng Việt; tiếng báo vẫn hoạt động.')
        }
      }
      synth.speak(utterance)
    } else {
      void speakFromServer(audio, text, done)
    }
    setLastWarning(text)
  }, [speakFromServer])

  /** Lấy vài biển ưu tiên nhất trong hàng đợi ra đọc thành một câu ngắn */
  const speakNext = useCallback(() => {
    const due = queue.current.take(performance.now())
    if (due.length) play(spokenWarnings(due), toLevel(due[0].level))
  }, [play])
  useEffect(() => { onIdle.current = speakNext }, [speakNext])

  const announce = useCallback((signs: readonly Sign[]) => {
    if (!enabledRef.current) return
    // Frame trống (detector lỡ 1 frame) vẫn đưa vào gate để cập nhật theo dõi; KHÔNG cancel(),
    // vì cancel() xoá trí nhớ "đã đọc" -> biển xuất hiện lại bị đọc lại từ đầu
    const now = performance.now()
    // Biển mới -> hàng đợi (biển chỉ mang tính thông tin chỉ hiện trên màn hình, không đọc)
    queue.current.push(gate.current.next(signs, now).filter((s) => toLevel(s.level) >= 1), now)
    const current = speaking.current && now < speaking.current.until ? speaking.current : null
    const top = queue.current.topLevel(now)
    // Giọng rảnh: đọc ngay. Đang đọc: chờ đọc xong, trừ khi biển đang chờ nguy hiểm hơn câu đang đọc
    if (top !== null && (!current || top > current.level)) speakNext()
  }, [speakNext])

  // Chrome nạp danh sách giọng bất đồng bộ: cập nhật thông báo khi giọng tiếng Việt có sẵn sau khi đã bật âm thanh
  useEffect(() => {
    const synth = window.speechSynthesis
    const onVoices = () => {
      if (mounted.current && enabledRef.current && context.current?.state === 'running') setNotice(voiceNotice())
    }
    synth?.addEventListener?.('voiceschanged', onVoices)
    return () => synth?.removeEventListener?.('voiceschanged', onVoices)
  }, [])

  const toggle = () => {
    enabledRef.current = !enabledRef.current
    setEnabled(enabledRef.current)
    cancel()
    if (enabledRef.current) void unlock()
    else setNotice('Đã tắt âm thanh.')
  }

  const test = async () => {
    const token = revision.current
    await unlock()
    if (mounted.current && token === revision.current) play('Chú ý biển báo giao thông.', 1)
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      cancel()
      const audio = context.current
      context.current = null
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {})
    }
  }, [cancel])

  return { enabled, notice, lastWarning, unlock, toggle, test, announce, cancel }
}
