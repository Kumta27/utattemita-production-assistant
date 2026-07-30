import express from 'express';

const VALID_STATUSES = [
  'unconfirmed',
  'researched',
  'strong_candidate',
  'want_to_sing',
  'decided',
  'on_hold',
  'passed',
];

export function candidatesRouter(db) {
  const router = express.Router();

  // カバー動画・カラオケ調査は候補に入れた曲だけ個別に行う運用のため（マサトの指摘、2026-07-29）、
  // 一覧に最新snapshotのカバー/スコア情報も一緒に返す。
  router.get('/', (req, res) => {
    const rows = db
      .prepare(
        `SELECT c.*, s.id AS song_id, s.title, s.artist, s.region_category,
          s.karaoke_available, s.karaoke_source, s.thumbnail_url,
          sn.id AS snapshot_id, sn.cover_count_estimated, sn.competition_level,
          sn.post_value_score, sn.valid_data_ratio
         FROM candidates c
         JOIN songs s ON s.id = c.song_id
         LEFT JOIN song_snapshots sn ON sn.id = (
           SELECT id FROM song_snapshots WHERE song_id = s.id ORDER BY searched_at DESC LIMIT 1
         )
         ORDER BY c.updated_at DESC`
      )
      .all();
    res.json(rows);
  });

  // 既存なら更新、無ければ新規作成（song_idはUNIQUE）。
  router.post('/', (req, res) => {
    const { songId, status, masatoFeedback, memo, tags } = req.body;
    if (!songId) {
      return res.status(400).json({ error: 'songId is required' });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }
    const tagsJson = tags ? JSON.stringify(tags) : null;

    const existing = db.prepare('SELECT * FROM candidates WHERE song_id = ?').get(songId);

    if (existing) {
      db.prepare(
        `UPDATE candidates SET
          status = COALESCE(?, status),
          masato_feedback = COALESCE(?, masato_feedback),
          memo = COALESCE(?, memo),
          tags = COALESCE(?, tags),
          updated_at = datetime('now')
        WHERE song_id = ?`
      ).run(status ?? null, masatoFeedback ?? null, memo ?? null, tagsJson, songId);
    } else {
      db.prepare(
        `INSERT INTO candidates (song_id, status, masato_feedback, memo, tags)
         VALUES (?, ?, ?, ?, ?)`
      ).run(songId, status || 'unconfirmed', masatoFeedback ?? null, memo ?? null, tagsJson);
    }

    const result = db
      .prepare(
        `SELECT c.*, s.title, s.artist FROM candidates c JOIN songs s ON s.id = c.song_id WHERE c.song_id = ?`
      )
      .get(songId);
    res.json(result);
  });

  return router;
}
