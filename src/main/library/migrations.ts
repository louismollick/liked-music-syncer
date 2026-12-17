/**
 * Numbered migrations, applied in order and tracked with PRAGMA user_version.
 * Append new migrations; never edit or remove one that has shipped, and never
 * drop user data.
 */
export const MIGRATIONS: string[] = [
  // 1: initial schema
  `
  CREATE TABLE tracks (
    id TEXT PRIMARY KEY,
    identity_key TEXT,
    adopted INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    artist_credits TEXT NOT NULL DEFAULT '[]',
    artist TEXT NOT NULL DEFAULT '',
    album TEXT NOT NULL DEFAULT '',
    album_artist TEXT NOT NULL DEFAULT '',
    release_id TEXT,
    release_kind TEXT,
    track_number INTEGER,
    track_total INTEGER,
    disc_number INTEGER,
    disc_total INTEGER,
    date TEXT,
    year INTEGER,
    duration_seconds REAL,
    genre TEXT,
    isrc TEXT,
    mb_recording_id TEXT,
    language TEXT,
    lyrics_status TEXT NOT NULL DEFAULT 'none',
    lyrics_source TEXT,
    lyrics_text TEXT,
    lyrics_checked_at TEXT,
    spotify_track_id TEXT,
    enrichment_errors TEXT NOT NULL DEFAULT '{}',
    cover_url TEXT,
    cover_path TEXT,
    match TEXT,
    refresh_requested INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL DEFAULT 'pending',
    current_step TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TEXT,
    last_error TEXT,
    last_error_kind TEXT,
    last_error_step TEXT,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX tracks_identity_key ON tracks(identity_key);
  CREATE INDEX tracks_state ON tracks(state);

  CREATE TABLE contributions (
    id TEXT PRIMARY KEY,
    source_key TEXT NOT NULL,
    kind TEXT NOT NULL,
    account_id TEXT,
    artist_id TEXT,
    track_id TEXT,
    source_video_id TEXT NOT NULL,
    release_id TEXT,
    liked_position INTEGER,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    raw TEXT NOT NULL DEFAULT '{}'
  );
  CREATE UNIQUE INDEX contributions_source_key ON contributions(source_key);
  CREATE INDEX contributions_track ON contributions(track_id);

  CREATE TABLE files (
    track_id TEXT PRIMARY KEY,
    relative_path TEXT NOT NULL,
    audio_video_id TEXT,
    size INTEGER NOT NULL,
    mtime_ms REAL NOT NULL,
    content_sha256 TEXT NOT NULL,
    tag_fields TEXT NOT NULL,
    lrc_sha256 TEXT,
    written_at TEXT NOT NULL,
    outside_edit TEXT
  );
  CREATE UNIQUE INDEX files_path ON files(relative_path);

  CREATE TABLE uploads (
    track_id TEXT PRIMARY KEY,
    remote_target TEXT,
    remote_path TEXT,
    hash_algo TEXT,
    content_hash TEXT,
    remote_size INTEGER,
    remote_mtime TEXT,
    lrc_remote_path TEXT,
    lrc_hash TEXT,
    lrc_remote_size INTEGER,
    tag_fields TEXT,
    local_sha256 TEXT,
    verified_at TEXT,
    uploaded_at TEXT NOT NULL
  );

  CREATE TABLE unmanaged_files (
    relative_path TEXT PRIMARY KEY,
    size INTEGER NOT NULL,
    mtime_ms REAL NOT NULL,
    seen_at TEXT NOT NULL,
    released INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE artists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    channel_id TEXT,
    image_path TEXT,
    image_checked_at TEXT,
    favorite INTEGER NOT NULL DEFAULT 0,
    suggested INTEGER NOT NULL DEFAULT 0,
    favorited_at TEXT,
    catalog_checked_at TEXT
  );

  CREATE TABLE track_artists (
    track_id TEXT NOT NULL,
    artist_id TEXT NOT NULL,
    position INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX track_artists_pk ON track_artists(track_id, artist_id);
  CREATE INDEX track_artists_artist ON track_artists(artist_id);

  CREATE TABLE source_snapshots (
    source TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    completed_at TEXT,
    item_count INTEGER,
    error TEXT,
    last_success_at TEXT
  );

  CREATE TABLE tombstones (
    id TEXT PRIMARY KEY,
    track_id TEXT,
    kind TEXT NOT NULL,
    path TEXT NOT NULL,
    remote_target TEXT,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    done_at TEXT
  );

  CREATE TABLE operations (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL,
    step TEXT NOT NULL,
    artifact TEXT NOT NULL,
    kind TEXT NOT NULL,
    from_path TEXT,
    to_path TEXT NOT NULL,
    expected_sha256 TEXT,
    audio_video_id TEXT,
    phase TEXT NOT NULL,
    started_at TEXT NOT NULL
  );

  CREATE TABLE track_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id TEXT NOT NULL,
    at TEXT NOT NULL,
    event TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX track_history_track ON track_history(track_id);

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    encrypted INTEGER NOT NULL DEFAULT 0
  );
  `,
  // 2: Favorite Artist becomes Full Discography
  `
  ALTER TABLE artists RENAME COLUMN favorite TO full_discography;
  ALTER TABLE artists RENAME COLUMN favorited_at TO full_discography_at;
  `,
  // 3: a merge's redundant copies wait for the surviving track's replacement
  `
  ALTER TABLE tombstones ADD COLUMN replacement_track_id TEXT;
  ALTER TABLE tombstones ADD COLUMN expected_sha256 TEXT;
  `,
  // 4: channel-page names and Official Artist Channel aliases. Null checks resume the backfill.
  `
  ALTER TABLE artists ADD COLUMN native_name TEXT;
  ALTER TABLE artists ADD COLUMN primary_channel_id TEXT;
  ALTER TABLE artists ADD COLUMN page_checked_at TEXT;
  ALTER TABLE artists ADD COLUMN alias_of TEXT;
  CREATE INDEX artists_primary_channel ON artists(primary_channel_id);
  `,
  // 5: exact vocal duplicates on instrumental titles. Normal reconciliation removes stale tags/sidecars.
  `
  UPDATE tracks SET lyrics_text = NULL, lyrics_status = 'none', lyrics_source = NULL, language = NULL
  WHERE lyrics_text IS NOT NULL AND lyrics_text != '' AND lyrics_instrumental(title) = 1
    AND EXISTS (
      SELECT 1 FROM tracks AS vocal
      WHERE lyrics_instrumental(vocal.title) = 0 AND vocal.lyrics_text = tracks.lyrics_text
    );
  `,
  // 6: Spotify contributions have a track ID in raw, never a YouTube video ID.
  `
  CREATE TABLE contributions_new (
    id TEXT PRIMARY KEY, source_key TEXT NOT NULL, kind TEXT NOT NULL,
    account_id TEXT, artist_id TEXT, track_id TEXT, source_video_id TEXT,
    release_id TEXT, liked_position INTEGER, first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, raw TEXT NOT NULL DEFAULT '{}'
  );
  INSERT INTO contributions_new SELECT * FROM contributions;
  DROP TABLE contributions;
  ALTER TABLE contributions_new RENAME TO contributions;
  CREATE UNIQUE INDEX contributions_source_key ON contributions(source_key);
  CREATE INDEX contributions_track ON contributions(track_id);
  `,
  // 7: the Albums list and album pages group and look up tracks by album
  `
  CREATE INDEX tracks_album ON tracks(album, album_artist);
  `,
  // 8: tracks marked for a one-time genre lookup
  `
  ALTER TABLE tracks ADD COLUMN genre_requested INTEGER NOT NULL DEFAULT 0;
  `,
  // 9: MusicBrainz is gone and Last.fm is the only genre source. Drop its columns
  // and mark every wanted track so the genre step replaces each genre from Last.fm.
  // Existing genres stay until a lookup succeeds.
  `
  ALTER TABLE tracks DROP COLUMN isrc;
  ALTER TABLE tracks DROP COLUMN mb_recording_id;
  UPDATE tracks SET genre_requested = 1
  WHERE match IS NOT NULL AND state NOT IN ('released', 'no_longer_wanted');
  `,
  // 10: Last.fm now needs a paid account, so iTunes fills empty genres (ADR 0013).
  // Mark every wanted, matched track without a genre for a lookup, and drop the
  // Last.fm failures and API key.
  `
  UPDATE tracks SET genre_requested = 1
  WHERE (genre IS NULL OR genre = '') AND match IS NOT NULL
    AND state NOT IN ('released', 'no_longer_wanted');
  UPDATE tracks SET enrichment_errors = json_remove(enrichment_errors, '$.lastfm')
  WHERE json_extract(enrichment_errors, '$.lastfm') IS NOT NULL;
  DELETE FROM settings WHERE key = 'lastfmApiKey';
  `,
  // 11: tempo and mood measured from each track's audio (src/main/analysis).
  // Every track starts without one, so the analyze step listens to the library.
  `
  ALTER TABLE tracks ADD COLUMN audio_analysis TEXT;
  `,
]
