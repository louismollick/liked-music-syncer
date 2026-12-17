import { describe, expect, it } from 'vitest'
import type { TrackRow } from '../../src/main/library/schema'
import { desiredSidecar } from '../../src/main/reconcile/desired'

const track = (fields: Partial<TrackRow>) =>
  ({
    lyricsStatus: 'synced',
    lyricsText: '[00:01.00]ひかり\n',
    ...fields,
  }) as TrackRow

describe('desiredSidecar', () => {
  it('starts with the lyrics language so Navidrome can report it', () => {
    expect(desiredSidecar(track({ language: 'ja' }))).toBe(
      '[lang:ja]\n[00:01.00]ひかり\n'
    )
  })

  it('leaves the header out when the language is unknown', () => {
    expect(desiredSidecar(track({ language: null }))).toBe('[00:01.00]ひかり\n')
  })

  it('writes no sidecar without synced lyrics', () => {
    expect(
      desiredSidecar(track({ lyricsStatus: 'plain', language: 'ja' }))
    ).toBeNull()
  })
})
