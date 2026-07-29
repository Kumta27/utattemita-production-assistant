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

  router.get('/', (req, res) => {
    const rows = db
      .prepare(
        `SELECT c.*, s.title, s.artist, s.region_category
         FROM candidates c
         JOIN songs s ON s.id = c.song_id
         ORDER BY c.updated_at DESC`
      )
      .all();
    res.json(rows);
  });

  // 既存なら更新、無ければ新規作成（song_idはUNIQUE）。
  router.post('/', (req, res) => {
    const { songId, status, masatoFeedback, memo } = req.body;
    if (!songId) {
      return res.status(400).json({ error: 'songId is required' });
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }

    const existing = db.prepare('SELECT * FROM candidates WHERE song_id = ?').get(songId);

    if (existing) {
      db.prepare(
        `UPDATE candidates SET
          status = COALESCE(?, status),
          masato_feedback = COALESCE(?, masato_feedback),
          memo = COALESCE(?, memo),
          updated_at = datetime('now')
        WHERE song_id = ?`
      ).run(status ?? null, masatoFeedback ?? null, memo ?? null, songId);
    } else {
      db.prepare(
        `INSERT INTO candidates (song_id, status, masato_feedback, memo)
         VALUES (?, ?, ?, ?)`
      ).run(songId, status || 'unconfirmed', masatoFeedback ?? null, memo ?? null);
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
