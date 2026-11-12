import { useCallback, useEffect, useRef, useState } from 'react'
import type { Sign } from '../api/types'
import { CameraWarningGate } from '../utils/cameraWarnings'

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

  const cancel = useCallback(() => {
    revision.current++
    gate.current.reset()
    window.speechSynthesis?.cancel()
    for (const oscillator of oscillators.current) {
      try { oscillator.stop() } catch { /* already ended */ }
    }
    oscillators.current.clear()
  }, [])

  const unlock = useCallback(async () => {
    if (!enabledRef.current) return
    const token = revision.current
    try {
      if (!context.current || context.current.state === 'closed') context.current = new AudioContext()
      await context.current.resume()
      if (!mounted.current || token !== revision.current) return
      const voice = window.speechSynthesis?.getVoices().find((v) => /^vi([_-]|$)/i.test(v.lang))
      setNotice(voice ? 'Đọc cảnh báo tiếng Việt và phát tiếng báo.' : 'Chưa có giọng tiếng Việt: dùng tiếng báo, nội dung hiện trên màn hình.')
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
    const synth = window.speechSynthesis
    const voice = synth?.getVoices().find((v) => /^vi([_-]|$)/i.test(v.lang))
    if (voice && typeof SpeechSynthesisUtterance !== 'undefined') {
      synth.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = 'vi-VN'
      utterance.voice = voice
      utterance.rate = 1
      utterance.onerror = (event) => {
        if (mounted.current && !['canceled', 'interrupted'].includes(event.error)) {
          setNotice('Không đọc được giọng tiếng Việt; tiếng báo vẫn hoạt động.')
        }
      }
      synth.speak(utterance)
    }
    setLastWarning(text)
  }, [])

  const announce = useCallback((signs: readonly Sign[]) => {
    if (!enabledRef.current) return
    if (!signs.length) { cancel(); return }
    const sign = gate.current.next(signs, performance.now())
    if (sign) play(sign.warning || sign.name, sign.level)
  }, [play, cancel])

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
