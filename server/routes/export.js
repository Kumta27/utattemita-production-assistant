import express from 'express';

const COLUMNS = [
  'title',
  'artist',
  'fetch_region',
  'region_category',
  'region_category_source',
  'bpm',
  'bpm_source',
  'key_of',
  'key_source',
  'genres',
  'genre_source',
  'vocal_synth_name',
  'vocal_synth_source',
  'karaoke_available',
  'karaoke_source',
  'release_date',
  'rank_in_trending',
  'view_count',
  'growth_rate',
  'cover_count_estimated',
  'competition_level',
  'post_value_score',
  'valid_data_ratio',
  'missing_ratio',
  'recommended_timing',
  'searched_at',
];

function csvEscape(value) {
  if (value == null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRouter(db) {
  const router = express.Router();

  router.get('/csv', (req, res) => {
    const rows = db
      .prepare(
        `SELECT
          s.title, s.artist, s.region_category, s.region_category_source, s.bpm, s.bpm_source, s.key_of, s.key_source,
          s.genres, s.genre_source, s.vocal_synth_name, s.vocal_synth_source,
          s.karaoke_available, s.karaoke_source, s.release_date,
          sn.fetch_region, sn.rank_in_trending, sn.view_count, sn.growth_rate,
          sn.cover_count_estimated, sn.competition_level,
          sn.post_value_score, sn.valid_data_ratio, sn.missing_ratio,
          sn.recommended_timing, sn.searched_at
        FROM songs s
        JOIN song_snapshots sn ON sn.id = (
          SELECT id FROM song_snapshots WHERE song_id = s.id ORDER BY searched_at DESC LIMIT 1
        )
        ORDER BY sn.post_value_score DESC NULLS LAST, sn.rank_in_trending ASC`
      )
      .all();

    const lines = [COLUMNS.join(',')];
    for (const row of rows) {
      lines.push(COLUMNS.map((col) => csvEscape(row[col])).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="utattemita_candidates.csv"');
    res.send('﻿' + lines.join('\n')); // BOM付きでExcelでの文字化けを防ぐ
  });

  return router;
}
