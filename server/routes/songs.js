import express from 'express';
import { lookupBpmKeyGenre } from '../services/getsongbpm.js';
import { lookupReleaseInfo, lookupGenreTags } from '../services/musicbrainz.js';

export function songsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const songs = db.prepare('SELECT * FROM songs ORDER BY id DESC').all();
    res.json(songs);
  });

  // BPM/キー/ジャンル/リリース日を外部APIで補完する。
  // 見つからなかった項目はsource='unknown'のまま残し、Masatoの手動入力を待つ設計（AI推定はしない）。
  router.post('/:id/enrich', async (req, res) => {
    const song = db.prepare('SELECT * FROM songs WHERE id = ?').get(req.params.id);
    if (!song) {
      return res.status(404).json({ error: 'song not found' });
    }

    try {
      const bpmKeyGenre = await lookupBpmKeyGenre(song.title, song.artist);
      const releaseInfo = await lookupReleaseInfo(song.title, song.artist);

      let genres = bpmKeyGenre?.genres || null;
      let genreSource = bpmKeyGenre?.genres ? 'api_getsongbpm' : 'unknown';

      if (!genres && releaseInfo?.musicbrainzId) {
        const mbGenres = await lookupGenreTags(releaseInfo.musicbrainzId);
        if (mbGenres) {
          genres = mbGenres.genres;
          genreSource = 'api_musicbrainz';
        }
      }

      db.prepare(
        `UPDATE songs SET
          bpm = ?, bpm_source = ?,
          key_of = ?, key_source = ?,
          genres = ?, genre_source = ?,
          release_date = ?,
          musicbrainz_id = ?,
          getsongbpm_id = ?,
          updated_at = datetime('now')
        WHERE id = ?`
      ).run(
        bpmKeyGenre?.bpm ?? null,
        bpmKeyGenre?.bpm ? 'api_getsongbpm' : 'unknown',
        bpmKeyGenre?.keyOf ?? null,
        bpmKeyGenre?.keyOf ? 'api_getsongbpm' : 'unknown',
        genres ? JSON.stringify(genres) : null,
        genreSource,
        releaseInfo?.releaseDate ?? null,
        releaseInfo?.musicbrainzId ?? null,
        bpmKeyGenre?.getsongbpmId ?? null,
        song.id
      );

      const updated = db.prepare('SELECT * FROM songs WHERE id = ?').get(song.id);
      res.json({
        song: updated,
        needsManualInput: {
          bpm: updated.bpm_source === 'unknown',
          key: updated.key_source === 'unknown',
          genre: updated.genre_source === 'unknown',
        },
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
