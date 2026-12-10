import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it } from 'vitest'
import { files, tracks } from '../../src/main/library/schema'
import { Harness, song } from './harness'

const open: Harness[] = []
async function started(lastfmApiKey = '') {
  const h = new Harness()
  h.settings.remoteEnabled = false
  open.push(h)
  h.catalog.likes = [song('a', 'a', 0), song('b', 'b', 1), song('c', 'c', 2)]
  await h.start()
  h.settings.lastfmApiKey = lastfmApiKey
  const id = (title: string) => h.rows().find((row) => row.title === title)!.id
  return { h, a: id('a'), b: id('b'), c: id('c') }
}
afterEach(async () => {
  for (const h of open.splice(0)) await h.close()
})

/** Manual actions report only the tracks they actually queued. */
describe('queued work counts', () => {
  it('rechecks lyrics only for wanted, checked tracks without synced lyrics', async () => {
    const { h, a, b } = await started()
    h.db
      .update(tracks)
      .set({ lyricsStatus: 'synced' })
      .where(eq(tracks.id, a))
      .run()
    h.db
      .update(tracks)
      .set({ state: 'no_longer_wanted' })
      .where(eq(tracks.id, b))
      .run()
    expect(h.reconciler.recheckLyrics()).toEqual({
      songs: 1,
      ahead: 0,
      checking: false,
    })
    // A second click changes nothing.
    expect(h.reconciler.recheckLyrics().songs).toBe(0)
    await h.idle()
    expect(h.reconciler.recheckLyrics().songs).toBe(1)
  })

  it('does not count a track with an outside edit, which waits for the user', async () => {
    const { h, a } = await started()
    h.reconciler.pause()
    h.db
      .update(files)
      .set({ outsideEdit: '["tags"]' })
      .where(eq(files.trackId, a))
      .run()
    expect(h.reconciler.recheckLyrics().songs).toBe(2)
  })

  it('counts download work queued ahead of a lyrics recheck', async () => {
    const { h, a } = await started()
    h.reconciler.pause()
    h.db
      .update(tracks)
      .set({ lyricsStatus: 'synced' })
      .where(eq(tracks.id, a))
      .run()
    expect(h.reconciler.refresh({ kind: 'track', id: a }).songs).toBe(1)
    expect(h.reconciler.recheckLyrics()).toEqual({
      songs: 2,
      ahead: 1,
      checking: false,
    })
  })

  it('looks up genres only for matched, wanted tracks not already marked', async () => {
    const { h, a, b } = await started('key')
    h.db.update(tracks).set({ genre: 'rock' }).where(eq(tracks.id, a)).run()
    h.db
      .update(tracks)
      .set({ state: 'no_longer_wanted' })
      .where(eq(tracks.id, b))
      .run()
    h.reconciler.pause()
    expect(h.reconciler.recheckGenres().songs).toBe(1)
    expect(h.reconciler.recheckGenres().songs).toBe(0)
  })

  it('refresh skips unwanted tracks and says when it checks a catalog', async () => {
    const { h, a, b } = await started()
    h.reconciler.pause()
    h.db
      .update(tracks)
      .set({ state: 'no_longer_wanted' })
      .where(eq(tracks.id, b))
      .run()
    expect(h.reconciler.refresh({ kind: 'track', id: b })).toEqual({
      songs: 0,
      ahead: 0,
      checking: false,
    })
    expect(h.reconciler.refresh({ kind: 'all' }).songs).toBe(2)
    const artistId = h.db.all<{ id: string }>(
      `SELECT artist_id AS id FROM track_artists WHERE track_id = '${a}'`
    )[0].id
    expect(h.reconciler.refresh({ kind: 'artist', id: artistId })).toEqual({
      songs: 2,
      ahead: 0,
      checking: true,
    })
  })

  it('retry all counts the tracks that needed attention', async () => {
    const { h, a } = await started()
    h.reconciler.pause()
    expect(h.reconciler.retryAll().songs).toBe(0)
    h.db
      .update(tracks)
      .set({ state: 'needs_attention', lastError: 'x' })
      .where(eq(tracks.id, a))
      .run()
    expect(h.reconciler.retryAll()).toEqual({
      songs: 1,
      ahead: 0,
      checking: false,
    })
  })
})
