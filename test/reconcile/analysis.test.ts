import path from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnalysisFailed } from '../../src/main/analysis/analyzer'
import { ANALYSIS_VERSION } from '../../src/main/analysis/moods'
import { tracks } from '../../src/main/library/schema'
import { readTags } from '../../src/main/tags/schema'
import { Harness, NEUTRAL_SCORES, song } from './harness'

const open: Harness[] = []
function harness() {
  const h = new Harness()
  h.settings.lyricsEnabled = false
  open.push(h)
  return h
}
afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

const ENERGETIC = {
  ...NEUTRAL_SCORES,
  relaxed: 0.05,
  aggressive: 0.95,
  arousal: 6.5,
}

describe('audio analysis step', () => {
  it('writes tempo and mood tags before the first upload', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    h.features = { bpm: 168, scores: ENERGETIC }
    const upload = vi.spyOn(h.deps.rclone, 'upload')
    await h.start()
    const audioUploads = upload.mock.calls.flatMap(([, , paths]) =>
      paths.filter((file) => file.endsWith('.m4a'))
    )
    expect(audioUploads).toHaveLength(1)
    const row = h.rows()[0]
    expect(h.analyzed).toHaveLength(1)
    expect(JSON.parse(row.audioAnalysis!)).toMatchObject({
      version: ANALYSIS_VERSION,
      bpm: 168,
    })
    const relative = h.file(row.id)!.relativePath
    for (const root of [h.library, h.remote]) {
      expect(readTags(path.join(root, relative)).fields).toMatchObject({
        bpm: 168,
        mood: 'energetic; aggressive',
      })
    }
    await h.check()
    expect(h.analyzed).toHaveLength(1)
  })

  it('stores a failure instead of decoding the file on every check', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    h.analysisError = new AnalysisFailed('Too short to analyze')
    await h.start()
    expect(h.rows()[0]).toMatchObject({ state: 'done' })
    expect(JSON.parse(h.rows()[0].audioAnalysis!).error).toBe(
      'Too short to analyze'
    )
    await h.check()
    expect(h.analyzed).toHaveLength(1)
  })

  it('analyzes the library again when the analyzer changes', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    await h.start()
    const row = h.rows()[0]
    const stale = { ...JSON.parse(row.audioAnalysis!), version: 0 }
    h.db
      .update(tracks)
      .set({ audioAnalysis: JSON.stringify(stale) })
      .where(eq(tracks.id, row.id))
      .run()
    h.features = { bpm: 90, scores: ENERGETIC }
    await h.check()
    expect(h.analyzed).toHaveLength(2)
    const relative = h.file(row.id)!.relativePath
    expect(readTags(path.join(h.remote, relative)).fields.bpm).toBe(90)
  })
})
