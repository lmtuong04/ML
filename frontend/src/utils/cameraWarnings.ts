import type { Sign } from '../api/types'
import { sortByLevel } from './detection'

export const CAMERA_CONFIDENCE = 0.65
export const CAMERA_DET_CONFIDENCE = 0.35
export const WARNING_COOLDOWN_MS = 5_000

export function reliableSigns(signs: readonly Sign[]): Sign[] {
  return signs.filter((s) => Number.isFinite(s.confidence) && s.confidence >= CAMERA_CONFIDENCE
    && Number.isFinite(s.det_confidence) && s.det_confidence >= CAMERA_DET_CONFIDENCE)
}

/** IDs restart every frame: stability and cooldown are keyed by sign code. */
export class CameraWarningGate {
  private previous = new Set<string>()
  private lastSeenAt = -Infinity
  private announced = new Map<string, number>()

  next(signs: readonly Sign[], now: number): Sign | null {
    const sorted = sortByLevel(reliableSigns(signs))
    const candidates = sorted.filter((s) => this.previous.has(s.code)
      && now - this.lastSeenAt < 4_000)
    this.previous = new Set(sorted.map((s) => s.code))
    this.lastSeenAt = now
    // While danger remains visible, do not interrupt it with a lesser warning.
    const top = sorted[0]?.level
    const chosen = candidates.find((s) => s.level === top
      && now - (this.announced.get(s.code) ?? -Infinity) >= WARNING_COOLDOWN_MS)
    if (!chosen) return null
    this.announced.set(chosen.code, now)
    return chosen
  }

  reset() {
    this.previous.clear()
    this.announced.clear()
    this.lastSeenAt = -Infinity
  }
}
