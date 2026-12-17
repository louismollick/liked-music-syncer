import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { describe, expect, it } from 'vitest'
import {
  extractFeatures,
  UnreadableFile,
} from '../../src/main/analysis/extract'
import { tempDir } from '../helpers/audio'

const ffmpeg = ffmpegPath as unknown as string

describe('audio analysis', () => {
  // Real Essentia and ONNX models from resources/models.
  it('finds the tempo of a click track and scores its mood', async () => {
    const file = path.join(tempDir(), 'clicks.m4a')
    // A 1 kHz click every half second: 120 BPM.
    execFileSync(ffmpeg, [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      "aevalsrc='if(lt(mod(t\\,0.5)\\,0.03)\\,sin(2*PI*1000*t)\\,0)':s=44100:d=30",
      '-c:a',
      'aac',
      '-y',
      file,
    ])
    const features = await extractFeatures({
      ffmpeg,
      modelsDir: path.resolve('resources/models'),
      file,
      durationSeconds: 30,
    })
    expect(features.bpm).toBe(120)
    for (const [key, value] of Object.entries(features.scores)) {
      const [min, max] =
        key === 'valence' || key === 'arousal' ? [1, 9] : [0, 1]
      expect(value).toBeGreaterThanOrEqual(min)
      expect(value).toBeLessThanOrEqual(max)
    }
  }, 60_000)

  it('blames the file when FFmpeg cannot decode it', async () => {
    const file = path.join(tempDir(), 'broken.m4a')
    writeFileSync(file, 'not audio')
    await expect(
      extractFeatures({
        ffmpeg,
        modelsDir: path.resolve('resources/models'),
        file,
        durationSeconds: null,
      })
    ).rejects.toBeInstanceOf(UnreadableFile)
  })
})
