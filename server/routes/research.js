import express from 'express';
import { fetchTrendingMusic, searchVocaloidTrending } from '../services/youtube.js';
import { parseArtistTitle, guessRegionCategory } from '../services/songParser.js';

const REGION_BY_SCOPE = {
  domestic: 'JP',
  overseas_english: 'US',
};

const VALID_SCOPES = ['domestic', 'overseas_english', 'both', 'vocaloid'];
// ボカロ検索の「累計再生数順」対象期間。無制限にすると何年も前の定番曲ばかりが上位を占め、
// 「早くカバーするスピード感」という目的と相性が悪くなるため、選べる期間を区切る（マサトの指摘、2026-07-30）。
const VALID_VOCALOID_WINDOW_DAYS = [1, 7, 30, 90, 180, 365];

export function researchRouter(db) {
  const router = express.Router();

  router.post('/run', async (req, res) => {
    const scope = req.body.scope || 'domestic';
    const topN = Number(req.body.topN) || 20;
    const vocaloidWindowDays = Number(req.body.vocaloidWindowDays) || 180;

    if (!VALID_SCOPES.includes(scope)) {
      return res.status(400).json({ error: `scope must be one of: ${VALID_SCOPES.join(', ')}` });
    }
    if (scope === 'vocaloid' && !VALID_VOCALOID_WINDOW_DAYS.includes(vocaloidWindowDays)) {
      return res
        .status(400)
        .json({ error: `vocaloidWindowDays must be one of: ${VALID_VOCALOID_WINDOW_DAYS.join(', ')}` });
    }

    const scopesToRun = scope === 'both' ? ['domestic', 'overseas_english'] : [scope];
    const results = [];

    try {
      for (const singleScope of scopesToRun) {
        // vocaloidスコープはJP/USのチャートではなく音源名での横断検索のため、fetch_regionはnull
        // （マサトの指摘: ハッシュタグに頼らず既知の音源名で直接検索する方が網羅性が高い、2026-07-29）。
        const regionCode = REGION_BY_SCOPE[singleScope] ?? null;
        const videos =
          singleScope === 'vocaloid'
            ? await searchVocaloidTrending(topN, vocaloidWindowDays)
            : await fetchTrendingMusic(regionCode, topN);

        const runInsert = db
          .prepare('INSERT INTO research_runs (scope, top_n) VALUES (?, ?)')
          .run(singleScope, topN);
        const researchRunId = runInsert.lastInsertRowid;

        for (const video of videos) {
          const { artist, title, parseConfidence } = parseArtistTitle(video.titleRaw, video.channelTitle);

          // fetch_region（この調査回でどちらのリストから見つかったか、事実）は曲ではなくsnapshot側の属性。
          // 同じ動画がJP/US両方の急上昇に登場することがあるため（Codexレビュー指摘、2026-07-29）。
          const { regionCategory, source } = guessRegionCategory({
            titleRaw: video.titleRaw,
            artist,
          });

          let song = db
            .prepare('SELECT * FROM songs WHERE youtube_video_id = ?')
            .get(video.videoId);

          if (!song) {
            const insert = db
              .prepare(
                `INSERT INTO songs
                  (title, artist, region_category, region_category_source, youtube_video_id, youtube_title_raw, youtube_published_at, thumbnail_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                title,
                artist,
                regionCategory,
                source,
                video.videoId,
                video.titleRaw,
                video.publishedAt ?? null,
                video.thumbnailUrl ?? null
              );
            song = db.prepare('SELECT * FROM songs WHERE id = ?').get(insert.lastInsertRowid);
          } else {
            // サムネイルは投稿者が差し替えることがあるため、再取得のたびに最新のURLへ更新する。
            db.prepare(`UPDATE songs SET thumbnail_url = ?, updated_at = datetime('now') WHERE id = ?`).run(
              video.thumbnailUrl ?? song.thumbnail_url,
              song.id
            );
            if (song.region_category === 'unclassified' && regionCategory !== 'unclassified') {
              // 既存曲の分類が未確定で、今回の推測がより具体的なら上書きする（unclassifiedへの後退はしない）。
              db.prepare(
                `UPDATE songs SET region_category = ?, region_category_source = ?, updated_at = datetime('now') WHERE id = ?`
              ).run(regionCategory, source, song.id);
            }
            song = db.prepare('SELECT * FROM songs WHERE id = ?').get(song.id);
          }

          // JP順位とUS順位は別の母集団なので比較できない。同じfetch_regionの前回snapshotのみと比較する
          // （Codexレビュー指摘、2026-07-29）。fetch_regionがnull（vocaloidスコープ）の場合も
          // IS句でNULL同士を正しく比較する。
          const prevSnapshot = db
            .prepare(
              `SELECT * FROM song_snapshots WHERE song_id = ? AND fetch_region IS ? ORDER BY searched_at DESC LIMIT 1`
            )
            .get(song.id, regionCode);

          const growthRate = prevSnapshot?.view_count
            ? (video.viewCount - prevSnapshot.view_count) / prevSnapshot.view_count
            : null;

          db.prepare(
            `INSERT INTO song_snapshots
              (research_run_id, song_id, fetch_region, rank_in_trending, view_count, growth_rate, momentum_basis)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            researchRunId,
            song.id,
            regionCode,
            video.rank,
            video.viewCount,
            growthRate,
            JSON.stringify({
              prev_rank: prevSnapshot?.rank_in_trending ?? null,
              prev_view_count: prevSnapshot?.view_count ?? null,
              parse_confidence: parseConfidence,
              rank_basis: video.rankBasis ?? 'official_chart', // ボカロ検索は'recent_popularity'（急上昇順ではない）
              rank_basis_window_days: video.rankBasisWindowDays ?? null, // 累計再生数順の対象期間（表示用）
              vocal_synth_matched_name: video.vocalSynthMatchedName ?? null,
            })
          );

          results.push({
            songId: song.id,
            title: song.title,
            artist: song.artist,
            fetchRegion: regionCode,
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

  // 過去の調査結果を、調査回（research_run）ごとにまとめて返す。
  // 1つの表に全部混ぜると、急上昇順とボカロの累計再生数順のように基準が違う順位が混在して
  // 分かりにくくなるため、調査を実行するたびに1ブロックとして分けて表示する（マサトの指摘、2026-07-30）。
  // 際限なく増え続けるのを避けるため、直近RECENT_RUNS_LIMIT件までに絞る。
  const RECENT_RUNS_LIMIT = 10;

  router.get('/latest', (req, res) => {
    const rows = db
      .prepare(
        `SELECT
          rr.id AS research_run_id, rr.scope, rr.run_at, rr.top_n,
          s.id AS song_id, s.title, s.artist, s.region_category, s.region_category_source,
          s.bpm, s.bpm_source, s.key_of, s.key_source, s.genres, s.genre_source,
          s.vocal_synth_name, s.vocal_synth_source,
          s.karaoke_available, s.karaoke_source,
          s.release_date, s.youtube_video_id, s.youtube_published_at, s.thumbnail_url,
          sn.id AS snapshot_id, sn.fetch_region, sn.rank_in_trending, sn.view_count, sn.growth_rate,
          sn.cover_count_estimated, sn.competition_level, sn.momentum_basis,
          sn.post_value_score, sn.valid_data_ratio, sn.missing_ratio,
          sn.recommended_timing, sn.searched_at
        FROM song_snapshots sn
        JOIN research_runs rr ON rr.id = sn.research_run_id
        JOIN songs s ON s.id = sn.song_id
        WHERE sn.research_run_id IN (
          SELECT id FROM research_runs ORDER BY run_at DESC LIMIT ?
        )
        ORDER BY rr.run_at DESC, sn.rank_in_trending ASC`
      )
      .all(RECENT_RUNS_LIMIT);

    const runsById = new Map();
    for (const row of rows) {
      if (!runsById.has(row.research_run_id)) {
        let rankBasis = 'official_chart';
        let rankBasisWindowDays = null;
        try {
          const basis = JSON.parse(row.momentum_basis || '{}');
          rankBasis = basis.rank_basis ?? rankBasis;
          rankBasisWindowDays = basis.rank_basis_window_days ?? null;
        } catch {
          // momentum_basisが壊れていても基準ラベルなしで表示は続ける
        }
        runsById.set(row.research_run_id, {
          researchRunId: row.research_run_id,
          scope: row.scope,
          runAt: row.run_at,
          topN: row.top_n,
          rankBasis,
          rankBasisWindowDays,
          songs: [],
        });
      }
      runsById.get(row.research_run_id).songs.push(row);
    }

    res.json(Array.from(runsById.values()));
  });

  return router;
}
