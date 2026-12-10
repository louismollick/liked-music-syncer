import path from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { artists, files, tracks } from '../../src/main/library/schema'
import {
  nextStep,
  runGenre,
  storedArtistGenre,
} from '../../src/main/reconcile/steps'
import { readTags } from '../../src/main/tags/schema'
import { Harness, song } from './harness'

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

const run = () => ({ signal: new AbortController().signal, progress: () => {} })

describe('genres', () => {
  it('asks iTunes for the primary artist when a track is acquired', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    h.matcher.genres.set('Test Artist', 'j-rock')
    await h.start()
    expect(h.rows()[0].genre).toBe('j-rock')
    expect(h.matcher.genreCalls).toEqual(['Test Artist'])
  })

  it('tries again on a later check when the lookup failed while matching', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    h.matcher.genres.set('Test Artist', 'rock')
    h.matcher.genreError = new Error('HTTP 403')
    await h.start()
    expect(h.rows()[0]).toMatchObject({ genre: null, genreRequested: true })
    expect(JSON.parse(h.rows()[0].enrichmentErrors).itunes).toBe('HTTP 403')

    h.matcher.genreError = null
    await h.check()
    expect(h.rows()[0]).toMatchObject({ genre: 'rock', genreRequested: false })
    expect(JSON.parse(h.rows()[0].enrichmentErrors).itunes).toBeUndefined()
  })

  it("copies the artist's most common stored genre instead of asking iTunes", async () => {
    const h = harness()
    h.catalog.likes = [song('a', 'a', 0), song('b', 'b', 1), song('c', 'c', 2)]
    await h.start()
    const id = (title: string) =>
      h.rows().find((row) => row.title === title)!.id
    h.db
      .update(tracks)
      .set({ genre: 'shoegaze' })
      .where(eq(tracks.id, id('a')))
      .run()
    h.db
      .update(tracks)
      .set({ genre: 'jazz' })
      .where(eq(tracks.id, id('b')))
      .run()
    h.matcher.genreCalls.length = 0
    h.matcher.genres.set('Test Artist', 'rock')
    h.reconciler.recheckGenres()
    await h.idle()
    expect(h.rows().find((row) => row.id === id('c'))?.genre).toBe('jazz')
    expect(h.matcher.genreCalls).toEqual([])

    h.db
      .update(tracks)
      .set({ genre: null })
      .where(eq(tracks.id, id('c')))
      .run()
    expect(storedArtistGenre(h.db, 'channel:artist-1')).toBe('jazz')
    h.db
      .update(tracks)
      .set({ genre: 'shoegaze' })
      .where(eq(tracks.id, id('c')))
      .run()
    expect(storedArtistGenre(h.db, 'channel:artist-1')).toBe('shoegaze')
  })

  it('reuses the stored genre of the canonical Artist for a merged channel', async () => {
    const h = harness()
    h.db
      .insert(artists)
      .values([
        { id: 'channel:main', name: 'Test Artist', channelId: 'main' },
        {
          id: 'channel:artist-1',
          name: 'Test Artist',
          channelId: 'artist-1',
          aliasOf: 'channel:main',
        },
      ])
      .run()
    h.catalog.likes = [song('a', 'a', 0), song('b', 'b', 1)]
    await h.start()
    const id = (title: string) =>
      h.rows().find((row) => row.title === title)!.id
    h.db
      .update(tracks)
      .set({ genre: 'shoegaze' })
      .where(eq(tracks.id, id('a')))
      .run()
    h.matcher.genreCalls.length = 0
    h.reconciler.recheckGenres()
    await h.idle()
    expect(h.rows().find((row) => row.id === id('b'))?.genre).toBe('shoegaze')
    expect(h.matcher.genreCalls).toEqual([])
  })

  it('never replaces a genre the track already has', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    await h.start()
    h.matcher.genreCalls.length = 0
    h.matcher.genres.set('Test Artist', 'pop')
    h.db.update(tracks).set({ genre: 'math rock' }).run()
    h.reconciler.refresh({ kind: 'all' })
    await h.idle()
    expect(h.rows()[0].genre).toBe('math rock')

    h.db.update(tracks).set({ genreRequested: true }).run()
    expect(await runGenre(h.deps, h.rows()[0], run())).toBe(true)
    expect(h.rows()[0]).toMatchObject({
      genre: 'math rock',
      genreRequested: false,
    })
    expect(h.matcher.genreCalls).toEqual([])
  })
})

describe('genre artist identity', () => {
  it('passes the trusted artist ID along with the name', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    const genre = vi.spyOn(h.matcher, 'genre')
    await h.start()
    expect(genre).toHaveBeenCalledWith(
      { id: 'channel:artist-1', name: 'Test Artist' },
      expect.anything()
    )
  })

  it('skips an Unidentified Artist, which has a name but no trusted ID', async () => {
    const h = harness()
    h.matcher.genres.set('Nameless', 'rock')
    h.catalog.likes = [
      {
        ...song('track'),
        artists: [{ name: 'Nameless', channelId: null }],
      },
    ]
    await h.start()
    expect(h.matcher.genreCalls).toEqual([])
    expect(h.rows()[0].genre).toBeNull()
  })

  it('skips a name that two different artists share in the library', async () => {
    const h = harness()
    h.matcher.genres.set('Test Artist', 'rock')
    // Another artist with the same name, up to case, already in the library.
    h.db
      .insert(artists)
      .values({
        id: 'channel:artist-2',
        name: 'TEST ARTIST',
        channelId: 'artist-2',
      })
      .run()
    h.catalog.likes = [song('track')]
    await h.start()
    expect(h.matcher.genreCalls).toEqual([])
    expect(h.rows()[0].genre).toBeNull()
  })
})

describe('Look up missing genres', () => {
  it('marks only tracks with an empty genre', async () => {
    const h = harness()
    h.catalog.likes = [song('a', 'a', 0), song('b', 'b', 1), song('c', 'c', 2)]
    await h.start()
    const [a, b, c] = ['a', 'b', 'c'].map(
      (title) => h.rows().find((row) => row.title === title)!.id
    )
    h.db.update(tracks).set({ genre: 'rock' }).where(eq(tracks.id, a)).run()
    h.db.update(tracks).set({ genre: '' }).where(eq(tracks.id, b)).run()
    h.reconciler.recheckGenres()
    const marked = (id: string) =>
      h.rows().find((row) => row.id === id)?.genreRequested
    expect([marked(a), marked(b), marked(c)]).toEqual([false, true, true])
  })

  it('looks up a genre before the track is retagged and uploaded', async () => {
    const h = harness()
    h.settings.remoteEnabled = true
    h.catalog.likes = [song('track')]
    await h.start()
    h.matcher.genreCalls.length = 0
    const before = h.rows()[0]
    expect(before.genre).toBeNull()
    const uploaded = h.upload(before.id)!

    // The planner puts the genre step ahead of the rewrite and the upload.
    // A stale file would need a rewrite and a new upload either way.
    h.db.update(files).set({ tagFields: '{}' }).run()
    h.matcher.genres.set('Test Artist', 'indie rock')
    h.reconciler.recheckGenres()
    const marked = h.rows()[0]
    expect(
      nextStep(h.db, marked, h.file(marked.id), uploaded, h.settings)
    ).toBe('genre')
    expect(
      nextStep(
        h.db,
        marked,
        h.file(marked.id),
        uploaded,
        h.settings,
        new Set([`genre:${marked.id}`])
      )
    ).toBe('retag')

    await h.idle()
    const after = h.rows()[0]
    expect(after).toMatchObject({ genre: 'indie rock', genreRequested: false })
    expect(h.matcher.genreCalls).toEqual(['Test Artist'])
    const relative = h.file(after.id)!.relativePath
    for (const root of [h.library, h.remote])
      expect(readTags(path.join(root, relative)).fields.genre).toBe(
        'indie rock'
      )
    expect(h.upload(after.id)?.localSha256).toBe(
      h.file(after.id)?.contentSha256
    )
    // One request per run, and no repeat once answered.
    await h.check()
    expect(h.matcher.genreCalls).toHaveLength(1)
  })

  it('does not mark a clean miss for another try, but retries a failure on the next check', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    await h.start()
    h.matcher.genreCalls.length = 0
    h.matcher.genreError = new Error('down')
    h.reconciler.recheckGenres()
    await h.idle()
    expect(h.matcher.genreCalls).toHaveLength(1)
    expect(h.rows()[0].genreRequested).toBe(true)
    expect(JSON.parse(h.rows()[0].enrichmentErrors).itunes).toBe('down')

    h.matcher.genreError = null
    await h.check()
    expect(h.matcher.genreCalls).toHaveLength(2)
    expect(h.rows()[0]).toMatchObject({ genre: null, genreRequested: false })
    expect(JSON.parse(h.rows()[0].enrichmentErrors).itunes).toBeUndefined()
  })

  it('waits for the network instead of failing the lookup, then asks once it is back', async () => {
    const h = new Harness({ probeBackoffMs: [30, 30] })
    open.push(h)
    h.settings.lyricsEnabled = false
    h.catalog.likes = [song('track')]
    await h.start()
    h.matcher.genreCalls.length = 0
    h.matcher.genres.set('Test Artist', 'indie rock')
    h.matcher.genreError = new Error('itunes: fetch failed (ENOTFOUND)')
    h.reconciler.recheckGenres()
    const end = Date.now() + 10_000
    while (
      !h.reconciler.activity().offline ||
      h.matcher.genreCalls.length < 2
    ) {
      if (Date.now() > end) throw new Error('Timed out waiting for offline')
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    // The lane waits; the track keeps its retries and its mark.
    expect(h.rows()[0]).toMatchObject({
      state: 'pending',
      attempts: 0,
      genreRequested: true,
    })
    expect(JSON.parse(h.rows()[0].enrichmentErrors).itunes).toBeUndefined()

    h.matcher.genreError = null
    await h.idle()
    expect(h.reconciler.activity().offline).toBe(false)
    expect(h.rows()[0]).toMatchObject({
      genre: 'indie rock',
      genreRequested: false,
    })
  })
})

describe('retiring MusicBrainz tags', () => {
  it('retags a file whose record still has an ISRC or MusicBrainz ID, but not one with nulls', async () => {
    const h = harness()
    h.catalog.likes = [song('track')]
    await h.start()
    const track = h.rows()[0]
    const file = h.file(track.id)!
    const stepFor = (extra: Record<string, unknown>) =>
      nextStep(
        h.db,
        track,
        {
          ...file,
          tagFields: JSON.stringify({
            ...JSON.parse(file.tagFields),
            ...extra,
          }),
        },
        h.upload(track.id),
        h.settings
      )
    expect(stepFor({})).toBeNull()
    expect(stepFor({ isrc: null, mbRecordingId: null })).toBeNull()
    expect(stepFor({ isrc: 'USABC2600001' })).toBe('retag')
    expect(stepFor({ mbRecordingId: 'recording' })).toBe('retag')
  })
})
