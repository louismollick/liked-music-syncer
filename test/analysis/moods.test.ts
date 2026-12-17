import { describe, expect, it } from 'vitest'
import {
  ANALYSIS_VERSION,
  analysisTags,
  type MoodScores,
  moodLabels,
  needsAnalysis,
} from '../../src/main/analysis/moods'

// Scores measured from real songs while tuning the thresholds.
const POWER_METAL: MoodScores = {
  relaxed: 0.01,
  aggressive: 0.99,
  happy: 0.15,
  sad: 0.07,
  party: 0.89,
  danceable: 0.38,
  valence: 3.1,
  arousal: 6.2,
}
const DREAM_POP: MoodScores = {
  relaxed: 0.78,
  aggressive: 0.02,
  happy: 0.19,
  sad: 0.77,
  party: 0,
  danceable: 0.62,
  valence: 4.1,
  arousal: 4.4,
}

describe('mood labels', () => {
  it('labels a loud, fast song energetic and aggressive', () => {
    expect(moodLabels(POWER_METAL)).toEqual(['energetic', 'aggressive'])
  })

  it('labels a slow, soft song chill and sad', () => {
    expect(moodLabels(DREAM_POP)).toEqual(['chill', 'sad'])
  })

  it('derives tag values from the stored analysis', () => {
    const raw = JSON.stringify({
      version: ANALYSIS_VERSION,
      audio: 'video',
      bpm: 178,
      scores: POWER_METAL,
    })
    expect(analysisTags(raw, 'video')).toEqual({
      bpm: 178,
      mood: 'energetic; aggressive',
    })
    // Another recording's scores never reach the new audio's tags.
    expect(analysisTags(raw, 'other')).toEqual({ bpm: null, mood: null })
    expect(analysisTags(null, 'video')).toEqual({ bpm: null, mood: null })
  })

  it('asks for a new analysis when the audio or the analyzer changes', () => {
    const raw = (version: number, audio: string) =>
      JSON.stringify({ version, audio, bpm: null, scores: null })
    expect(needsAnalysis(null, 'a')).toBe(true)
    expect(needsAnalysis(raw(ANALYSIS_VERSION, 'a'), 'a')).toBe(false)
    expect(needsAnalysis(raw(ANALYSIS_VERSION, 'a'), 'b')).toBe(true)
    expect(needsAnalysis(raw(ANALYSIS_VERSION - 1, 'a'), 'a')).toBe(true)
  })
})
