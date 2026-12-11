# Fill empty genres from the library, then iTunes

Supersedes ADR 0011. Since December 2026 the Last.fm API only answers for keys whose owner pays for Last.fm Pro; every lookup returned HTTP 403 "Pro Required", so new tracks stopped getting genres. Last.fm and its API key setting are gone.

A track keeps the genre it has. Only a track with no genre gets a lookup, for its primary credited artist:

1. The genre the library already stores for that Artist, by trusted artist ID: the most common one across tracks that credit it first. Once one track of an artist has a genre, later tracks copy it without a request. Nothing new is stored; iTunes answers are only kept in memory until the next check.
2. Otherwise the iTunes Search API (`entity=musicArtist`, US storefront, no key). Its `primaryGenreName` maps onto the vendored genre list (genres.txt): names already in it are used as is, a few get an explicit alias (Alternative to alternative rock, Hip-Hop/Rap to hip hop, R&B/Soul to r&b), and the rest (Soundtrack, Video Game, Anime, World) give no genre.

A failed lookup never strips a genre and marks the track to try again on a later check. A clean miss leaves the track empty until a Refresh or "Look up missing genres" asks again. Migration 10 marks every wanted, matched track without a genre for a lookup and drops the stale Last.fm errors and key, so tracks that missed their genre during the outage fill in on their own.

Artist identity follows ADR 0001: Unidentified Artists get no genre, and names shared by more than one Artist in the library are never sent to iTunes. iTunes lists many unrelated artists under one name, so only results with exactly the artist's name count, same case first and any case when none has it, and when those disagree on the genre the artist gets none.

Why iTunes: on 45 random library artists it gave a genre for 30 (Last.fm had 33), and together with the Last.fm genres already stored, 40 have one. MusicBrainz, Deezer and Wikidata added no coverage or found wrong artists. iTunes allows about 20 requests a minute, so requests are spaced 3 seconds apart; reuse keeps that to one per artist.

Trade-offs: iTunes genres are coarse (rock, metal, j-pop, alternative rock), one per artist. Storefronts disagree on some artists, and the US one is used everywhere. The disagreement rule skips famous artists with many namesakes (Ado, Bloc Party, Joji); taking iTunes' first result would cover them but hand obscure artists a famous namesake's genre.
