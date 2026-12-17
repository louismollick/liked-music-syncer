/**
 * Audio Analysis: what a track sounds like (tempo and mood), measured once from
 * its audio and stored on the track. Tags are derived from the stored scores,
 * so changing the label rules below only retags; it never listens again.
 */

/**
 * Bump when the measurement itself changes (models, excerpt, decoding), so
 * every track is listened to again. Label rule changes need no bump.
 */
export const ANALYSIS_VERSION = 1

/** Model outputs averaged over the excerpt. Probabilities are 0..1; valence and arousal are 1..9. */
export interface MoodScores {
  relaxed: number
  aggressive: number
  happy: number
  sad: number
  party: number
  danceable: number
  valence: number
  arousal: number
}

export interface AudioFeatures {
  /** Beats per minute, rounded; null when no beat was found. */
  bpm: number | null
  scores: MoodScores
}

/** Stored in tracks.audio_analysis as JSON. */
export interface AudioAnalysis {
  version: number
  /** The Recording's catalog video ID the audio came from; new audio means a new analysis. */
  audio: string
  bpm: number | null
  scores: MoodScores | null
  /** Why the analysis failed. A failed analysis is not retried until the version changes. */
  error?: string
}

/** Mood labels in the order they are written. Kashi-Koi and other players read them from the MOOD tag. */
export const MOOD_LABELS = [
  'energetic',
  'chill',
  'happy',
  'sad',
  'aggressive',
  'danceable',
] as const
export type MoodLabel = (typeof MOOD_LABELS)[number]

/**
 * Turns scores into the labels written to the MOOD tag. Thresholds were set on
 * 146 random songs of a rock-heavy library so each label covers 14 to 28% of
 * it; the models score most rock high on aggressive, party and danceable, so
 * those thresholds sit near the top of the range.
 */
export function moodLabels(scores: MoodScores): MoodLabel[] {
  const rules: Record<MoodLabel, boolean> = {
    energetic: scores.arousal >= 6.2 && scores.relaxed < 0.2,
    chill: scores.relaxed >= 0.35 && scores.aggressive < 0.5,
    happy: scores.happy >= 0.8 && scores.valence >= 5.2,
    sad: scores.sad >= 0.4,
    aggressive: scores.aggressive >= 0.9,
    danceable: scores.danceable >= 0.95 && scores.party >= 0.85,
  }
  return MOOD_LABELS.filter((label) => rules[label])
}

export function parseAnalysis(raw: string | null): AudioAnalysis | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as AudioAnalysis
  } catch {
    return null
  }
}

/** True when the track has no usable analysis of its current audio. */
export function needsAnalysis(raw: string | null, audio: string): boolean {
  const analysis = parseAnalysis(raw)
  return (
    !analysis ||
    analysis.version !== ANALYSIS_VERSION ||
    analysis.audio !== audio
  )
}

/**
 * BPM and MOOD tag values for a track's stored analysis of `audio`, its
 * current recording; null when absent or made from other audio.
 */
export function analysisTags(
  raw: string | null,
  audio: string | null
): {
  bpm: number | null
  mood: string | null
} {
  const stored = parseAnalysis(raw)
  const analysis = stored?.audio === audio ? stored : null
  const labels = analysis?.scores ? moodLabels(analysis.scores) : []
  return {
    bpm: analysis?.bpm ?? null,
    mood: labels.length ? labels.join('; ') : null,
  }
}
