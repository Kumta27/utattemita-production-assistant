import express from 'express';
import { fetchTrendingMusic } from '../services/youtube.js';
import { parseArtistTitle, guessRegionCategory } from '../services/songParser.js';

const REGION_BY_SCOPE = {
  domestic: 'JP',
  overseas_english: 'US',
};

export function researchRouter(db) {
  const router = express.Router();

  router.post('/run', async (req, res) => {
    const scope = req.body.scope || 'domestic';
    const topN = Number(req.body.topN) || 20;

    if (scope !== 'domestic' && scope !== 'overseas_english' && scope !== 'both') {
      return res.status(400).json({ error: "scope must be 'domestic', 'overseas_english', or 'both'" });
    }

    const scopesToRun = scope === 'both' ? ['domestic', 'overseas_english'] : [scope];
    const results = [];

    try {
      for (const singleScope of scopesToRun) {
        const regionCode = REGION_BY_SCOPE[singleScope];
        const videos = await fetchTrendingMusic(regionCode, topN);

        const runInsert = db
          .prepare('INSERT INTO research_runs (scope, top_n) VALUES (?, ?)')
          .run(singleScope, topN);
        const researchRunId = runInsert.lastInsertRowid;

        for (const video of videos) {
          const { artist, title, parseConfidence } = parseArtistTitle(video.titleRaw, video.channelTitle);

          let song = db
            .prepare('SELECT * FROM songs WHERE youtube_video_id = ?')
            .get(video.videoId);

          if (!song) {
            // fetch_region（取得元リスト）と region_category（国内曲/海外英語曲の分類）は別物。
            // JP急上昇に海外曲、US急上昇に非英語曲が混ざるため、region_categoryは推測に留める。
            const { regionCategory, source } = guessRegionCategory({
              titleRaw: video.titleRaw,
              artist,
              fetchRegion: regionCode,
            });
            const insert = db
              .prepare(
                `INSERT INTO songs
                  (title, artist, fetch_region, region_category, region_category_source, youtube_video_id, youtube_title_raw)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
              )
              .run(title, artist, regionCode, regionCategory, source, video.videoId, video.titleRaw);
            song = db.prepare('SELECT * FROM songs WHERE id = ?').get(insert.lastInsertRowid);
          }

          const prevSnapshot = db
            .prepare(
              `SELECT * FROM song_snapshots WHERE song_id = ? ORDER BY searched_at DESC LIMIT 1`
            )
            .get(song.id);

          const growthRate = prevSnapshot?.view_count
            ? (video.viewCount - prevSnapshot.view_count) / prevSnapshot.view_count
            : null;

          db.prepare(
            `INSERT INTO song_snapshots
              (research_run_id, song_id, rank_in_trending, view_count, growth_rate, momentum_basis)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(
            researchRunId,
            song.id,
            video.rank,
            video.viewCount,
            growthRate,
            JSON.stringify({
              prev_rank: prevSnapshot?.rank_in_trending ?? null,
              prev_view_count: prevSnapshot?.view_count ?? null,
              parse_confidence: parseConfidence,
            })
          );

          results.push({
            songId: song.id,
            title: song.title,
            artist: song.artist,
            fetchRegion: song.fetch_region,
            regionCategory: song.region_category,
            rank: video.rank,
            viewCount: video.viewCount,
            growthRate,
            isNewSong: !prevSnapshot,
            titleParseConfidence: parseConfidence,
          });
        }
      }

      res.json({ scope, topN, count: results.length, songs: results });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 各曲の最新スナップショットを一覧表示用に返す。
  router.get('/latest', (req, res) => {
    const rows = db
      .prepare(
        `SELECT
          s.id AS song_id, s.title, s.artist, s.fetch_region, s.region_category, s.region_category_source,
          s.bpm, s.bpm_source, s.key_of, s.key_source, s.genres, s.genre_source,
          s.release_date, s.youtube_video_id,
          sn.id AS snapshot_id, sn.rank_in_trending, sn.view_count, sn.growth_rate,
          sn.cover_count_estimated, sn.competition_level,
          sn.post_value_score, sn.valid_data_ratio, sn.missing_ratio,
          sn.recommended_timing, sn.searched_at
        FROM songs s
        JOIN song_snapshots sn ON sn.id = (
          SELECT id FROM song_snapshots WHERE song_id = s.id ORDER BY searched_at DESC LIMIT 1
        )
        ORDER BY sn.searched_at DESC, sn.rank_in_trending ASC`
      )
      .all();

    res.json(rows);
  });

  return router;
}
