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

/** The mood written to the MOOD tag. Kashi-Koi and other players read it from there. */
export type MoodLabel = 'energetic' | 'chill'

/**
 * A song's one mood, or null for the middle ground. Only the energy reading
 * held up in a spot check of a rock-heavy library: loud bands (Kishida Kyodan)
 * read energetic, soft ones (Lily Chou-Chou, toe, showmore) relaxed. Happy
 * fired on most loud songs and sad on most calm ones, so neither is a label.
 * On 180 random songs this gives 34% energetic and 13% chill.
 */
export function moodLabel(scores: MoodScores): MoodLabel | null {
  if (scores.arousal >= 6.2 && scores.relaxed < 0.2) return 'energetic'
  if (scores.relaxed >= 0.5) return 'chill'
  return null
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
  return {
    bpm: analysis?.bpm ?? null,
    mood: analysis?.scores ? moodLabel(analysis.scores) : null,
  }
}
