import { describe, expect, it } from 'vitest'
import {
  createItunesGenres,
  itunesArtistGenre,
  itunesGenre,
} from '../../src/main/match/itunes'
import { createHttpClient } from '../../src/main/net/http'

const artist = (artistName: string, primaryGenreName?: string) => ({
  wrapperType: 'artist',
  artistName,
  primaryGenreName,
})

describe('iTunes genres', () => {
  it('maps iTunes genre names onto the genre list, and drops the rest', () => {
    expect(itunesGenre('Rock')).toBe('rock')
    expect(itunesGenre('J-Pop')).toBe('j-pop')
    expect(itunesGenre('Hard Rock')).toBe('hard rock')
    expect(itunesGenre('Electronica')).toBe('electronica')
    expect(itunesGenre('Alternative')).toBe('alternative rock')
    expect(itunesGenre('Hip-Hop/Rap')).toBe('hip hop')
    expect(itunesGenre('R&B/Soul')).toBe('r&b')
    expect(itunesGenre('Singer/Songwriter')).toBe('singer-songwriter')
    for (const name of ['Soundtrack', 'Video Game', 'Anime', 'World', 'Vocal'])
      expect(itunesGenre(name)).toBeNull()
  })

  it('takes only exact name matches, same case first, and none when they disagree', () => {
    const results = (...list: ReturnType<typeof artist>[]) => ({
      resultCount: list.length,
      results: list,
    })
    // Full-width letters still match; a longer name does not.
    expect(
      itunesArtistGenre(
        results(artist('tricot', 'Rock'), artist('tricot fan', 'Pop')),
        'ｔｒｉｃｏｔ'
      )
    ).toBe('rock')
    expect(
      itunesArtistGenre(results(artist('tricot fan', 'Pop')), 'tricot')
    ).toBeNull()
    // The same-case name wins over namesakes that differ only in case.
    const tool = results(
      artist('TOOL', 'Metal'),
      artist('Tool', 'Techno'),
      artist('Tool', 'House')
    )
    expect(itunesArtistGenre(tool, 'TOOL')).toBe('metal')
    expect(itunesArtistGenre(tool, 'Tool')).toBeNull()
    expect(itunesArtistGenre(tool, 'tool')).toBeNull()
    expect(itunesArtistGenre(results(artist('TOOL', 'Metal')), 'Tool')).toBe(
      'metal'
    )
    // A same-case result without a genre still rules out other-case namesakes.
    expect(
      itunesArtistGenre(
        results(artist('Tool'), artist('TOOL', 'Metal')),
        'Tool'
      )
    ).toBeNull()
    // Same-name artists that agree are fine; a result without a genre says nothing.
    expect(
      itunesArtistGenre(
        results(artist('Echo', 'Rock'), artist('Echo', 'Rock'), artist('Echo')),
        'Echo'
      )
    ).toBe('rock')
    expect(itunesArtistGenre(results(artist('Echo')), 'Echo')).toBeNull()
    // An unmapped genre still counts as a disagreement before it is dropped.
    expect(
      itunesArtistGenre(
        results(artist('Echo', 'Soundtrack'), artist('Echo', 'Metal')),
        'Echo'
      )
    ).toBeNull()
    expect(
      itunesArtistGenre(results(artist('Echo', 'Soundtrack')), 'Echo')
    ).toBeNull()
  })

  it('asks the US storefront once per artist ID', async () => {
    const urls: URL[] = []
    const http = createHttpClient(
      async (raw) => {
        urls.push(new URL(raw))
        return Response.json({ results: [artist('tricot', 'Rock')] })
      },
      Date.now,
      async () => {}
    )
    const genres = createItunesGenres(http)
    const tricot = { id: 'channel:UC-tricot', name: 'tricot' }
    expect(await genres.lookup(tricot)).toBe('rock')
    expect(await genres.lookup({ ...tricot, name: 'Tricot' })).toBe('rock')
    expect(urls).toHaveLength(1)
    expect(urls[0].origin + urls[0].pathname).toBe(
      'https://itunes.apple.com/search'
    )
    expect(Object.fromEntries(urls[0].searchParams)).toEqual({
      term: 'tricot',
      entity: 'musicArtist',
      country: 'US',
      limit: '10',
    })
    // Another artist with the same name is asked separately.
    await genres.lookup({ id: 'channel:other', name: 'tricot' })
    expect(urls).toHaveLength(2)
    genres.clear()
    await genres.lookup(tricot)
    expect(urls).toHaveLength(3)
  })
})
