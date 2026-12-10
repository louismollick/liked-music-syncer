import { z } from 'zod'
import type { HttpClient } from '../net/http'
import genreList from './genres.txt?raw'

/** Genre-list key: lowercase, without spaces and hyphens, so "Hard Rock" finds "hard rock". */
const genreKey = (name: string) => name.toLowerCase().replace(/[\s-]/g, '')

/** The vendored list of recognized genre names (genres.txt), keyed by genreKey. */
const GENRES = new Map(
  genreList
    .split('\n')
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean)
    .map((genre) => [genreKey(genre), genre])
)

/**
 * iTunes genre names that are not in genres.txt but have an obvious entry
 * there. Any other name outside the list (Soundtrack, Video Game, Anime, World,
 * Vocal...) gives no genre rather than an invented one.
 */
const ALIASES: Record<string, string> = {
  alternative: 'alternative rock',
  'hip-hop/rap': 'hip hop',
  rap: 'hip hop',
  'r&b/soul': 'r&b',
  'singer/songwriter': 'singer-songwriter',
  'prog-rock/art rock': 'progressive rock',
  'cantopop/hk-pop': 'cantopop',
  'pop latino': 'latin pop',
  kayokyoku: 'kayōkyoku',
}

/** An iTunes primaryGenreName as a genres.txt entry, or null when it has none. */
export function itunesGenre(name: string): string | null {
  const lower = name.trim().toLowerCase()
  return ALIASES[lower] ?? GENRES.get(genreKey(lower)) ?? null
}

/** Artist names compare after NFKC and collapsing whitespace. */
const nameKey = (name: string) =>
  name.normalize('NFKC').replace(/\s+/g, ' ').trim()

const searchSchema = z.object({
  results: z.array(
    z.object({
      artistName: z.string(),
      primaryGenreName: z.string().optional(),
    })
  ),
})

/**
 * The genre for an artist from an iTunes artist search. Only results with
 * exactly the artist's name count: same case first, any case when none has it.
 * iTunes lists many unrelated artists under one name, so when those results
 * disagree on the genre the artist gets none rather than a namesake's.
 */
export function itunesArtistGenre(
  payload: unknown,
  name: string
): string | null {
  const withGenre = searchSchema
    .parse(payload)
    .results.flatMap(({ artistName, primaryGenreName }) =>
      primaryGenreName
        ? [{ name: nameKey(artistName), genre: primaryGenreName }]
        : []
    )
  const key = nameKey(name)
  const sameCase = withGenre.filter((result) => result.name === key)
  const matches = sameCase.length
    ? sameCase
    : withGenre.filter(
        (result) => result.name.toLowerCase() === key.toLowerCase()
      )
  const genres = new Set(matches.map((result) => result.genre))
  return genres.size === 1 ? itunesGenre([...genres][0]) : null
}

/**
 * Genres from the iTunes Search API (keyless, US storefront), cached by our
 * trusted artist ID until cleared. iTunes only takes a name, so callers must
 * not ask for artists whose name is ambiguous or unidentified.
 */
export function createItunesGenres(http: HttpClient) {
  const cache = new Map<string, string | null>()
  return {
    clear: () => cache.clear(),
    async lookup(
      artist: { id: string; name: string },
      signal?: AbortSignal
    ): Promise<string | null> {
      const cached = cache.get(artist.id)
      if (cached !== undefined) return cached
      const url = new URL('https://itunes.apple.com/search')
      url.searchParams.set('term', artist.name)
      url.searchParams.set('entity', 'musicArtist')
      url.searchParams.set('country', 'US')
      url.searchParams.set('limit', '10')
      const genre = itunesArtistGenre(
        await http.json<unknown>(url.toString(), { host: 'itunes', signal }),
        artist.name
      )
      cache.set(artist.id, genre)
      return genre
    },
  }
}
