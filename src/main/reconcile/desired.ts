import { analysisTags } from '../analysis/moods'
import {
  type ArtistCredit,
  joinArtistNames,
  normalizeArtistCredits,
} from '../domain'
import { layoutPath } from '../inventory/layout'
import type { TrackRow } from '../library/schema'
import type { Match } from '../match/types'
import { LMS_TAG_SCHEMA_VERSION, type TagFields } from '../tags/schema'

/**
 * What a track's Managed File should contain, computed only from saved facts
 * (the Match, lyrics text, processed cover). No network: this is what makes
 * retagging after a tag-rule change free.
 */

export function parseMatch(track: TrackRow): Match | null {
  if (!track.match) return null
  try {
    return JSON.parse(track.match) as Match
  } catch {
    return null
  }
}

export function trackCredits(track: TrackRow): ArtistCredit[] {
  try {
    return normalizeArtistCredits(JSON.parse(track.artistCredits))
  } catch {
    return []
  }
}

export function desiredTagFields(
  track: TrackRow,
  coverSha256: string | null,
  sourceOrigin: string | null
): TagFields {
  const match = parseMatch(track)
  const credits = trackCredits(track)
  const release = match?.release ?? null
  return {
    title: track.title.trim() || null,
    artist: track.artist.trim() || joinArtistNames(credits) || null,
    album: track.album.trim() || null,
    albumArtist: track.albumArtist.trim() || null,
    trackNumber: release ? (track.trackNumber ?? null) : 1,
    trackTotal: release ? (track.trackTotal ?? null) : 1,
    discNumber: release ? (track.discNumber ?? null) : null,
    discTotal: release ? (track.discTotal ?? null) : null,
    date: track.date ?? (track.year ? String(track.year) : null),
    genre: track.genre ?? null,
    language: track.language ?? null,
    ...analysisTags(track.audioAnalysis, match?.catalogVideoId ?? null),
    lyrics: track.lyricsText?.trim() || null,
    coverSha256,
    lms: {
      schemaVersion: LMS_TAG_SCHEMA_VERSION,
      sourceVideoId: match?.sourceVideoId ?? null,
      resolvedVideoId: match?.catalogVideoId ?? null,
      spotifyTrackId: track.spotifyTrackId ?? null,
      sourceOrigin,
      resolutionMethod: match?.resolutionMethod ?? null,
      releaseBrowseId: release?.browseId ?? null,
      releaseTitle: release?.title ?? null,
      releaseKind: release?.kind ?? null,
      artistCredits: credits,
      releaseArtistCredits: release?.artists ?? [],
      matchConfirmed: match?.confirmed === true,
    },
  }
}

export function desiredPath(track: TrackRow): string {
  const match = parseMatch(track)
  return layoutPath({
    title: track.title,
    album: track.album,
    albumArtist: track.albumArtist,
    trackNumber: track.trackNumber,
    hasRelease: Boolean(match?.release ?? track.releaseId),
  })
}

/**
 * The `.lrc` sidecar content, or null when the track has no synced lyrics.
 * A known language goes first as `[lang:xx]`: Navidrome reads that header and
 * reports it as the lyrics' `lang`, which is otherwise always `xxx`.
 */
export function desiredSidecar(track: TrackRow): string | null {
  if (track.lyricsStatus !== 'synced' || !track.lyricsText) return null
  const header = track.language ? `[lang:${track.language}]\n` : ''
  return `${header}${track.lyricsText.trim()}\n`
}
