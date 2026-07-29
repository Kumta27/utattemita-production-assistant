import express from 'express';
import { lookupBpmKeyGenre } from '../services/getsongbpm.js';
import { lookupReleaseInfo, lookupGenreTags } from '../services/musicbrainz.js';
import { searchCoverVideos, getVideoStatistics, searchKaraokeVideos, getVideoSnippet } from '../services/youtube.js';
import { computePostValueScore } from '../services/scoring.js';
import { detectVocalSynth } from '../services/vocalSynth.js';
import { descriptionMentionsKaraoke } from '../services/karaokeDetection.js';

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

      // VOCALOID/UTAU曲は「feat. 可不」「シャルル/flower」のような表記で検出できることが多く、
      // #ボカロ ハッシュタグに頼るより網羅性が高い（マサトの指摘、2026-07-29）。
      // ジャンル配列とsourceを共有すると「API実測」に誤解されるため、独立列で持つ（Codexレビュー指摘、2026-07-29）。
      const vocalSynth = detectVocalSynth(song.youtube_title_raw);

      db.prepare(
        `UPDATE songs SET
          bpm = ?, bpm_source = ?,
          key_of = ?, key_source = ?,
          genres = ?, genre_source = ?,
          vocal_synth_name = COALESCE(?, vocal_synth_name),
          vocal_synth_source = COALESCE(?, vocal_synth_source),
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
        vocalSynth.detected ? vocalSynth.matchedName : null,
        vocalSynth.detected ? 'heuristic' : null,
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

  // Masatoが国内曲/海外英語曲を手動で確定する（ヒューリスティックで自信が持てなかった場合の解消手段）。
  router.post('/:id/region-category', (req, res) => {
    const { regionCategory } = req.body;
    if (!['domestic', 'overseas_english'].includes(regionCategory)) {
      return res.status(400).json({ error: "regionCategory must be 'domestic' or 'overseas_english'" });
    }
    const song = db.prepare('SELECT * FROM songs WHERE id = ?').get(req.params.id);
    if (!song) {
      return res.status(404).json({ error: 'song not found' });
    }

    db.prepare(
      `UPDATE songs SET region_category = ?, region_category_source = 'masato_input', updated_at = datetime('now') WHERE id = ?`
    ).run(regionCategory, song.id);

    res.json(db.prepare('SELECT * FROM songs WHERE id = ?').get(song.id));
  });

  // カバー動画（歌ってみた需要・競合状況）を検索し、最新のsnapshotに反映する。
  // search.listは100unit/回と高コストなので、呼び出し側（画面）で上位候補のみに絞ること。
  router.post('/:id/cover-research', async (req, res) => {
    const song = db.prepare('SELECT * FROM songs WHERE id = ?').get(req.params.id);
    if (!song) {
      return res.status(404).json({ error: 'song not found' });
    }

    const latestSnapshot = db
      .prepare('SELECT * FROM song_snapshots WHERE song_id = ? ORDER BY searched_at DESC LIMIT 1')
      .get(song.id);
    if (!latestSnapshot) {
      return res.status(400).json({ error: 'no snapshot found for this song; run /api/research/run first' });
    }

    try {
      const covers = await searchCoverVideos(song.title, song.artist, 10);
      const stats = await getVideoStatistics(covers.map((c) => c.videoId));
      const viewCounts = covers.map((c) => stats[c.videoId] ?? 0).sort((a, b) => b - a);

      const coverCountEstimated = covers.length;
      const coverTopViewRange = viewCounts.length > 0 ? `${viewCounts[viewCounts.length - 1]}-${viewCounts[0]}` : null;
      const competitionLevel = coverCountEstimated >= 8 ? 'high' : coverCountEstimated >= 3 ? 'medium' : 'low';

      db.prepare(
        `UPDATE song_snapshots SET
          cover_count_estimated = ?, cover_count_confidence = 'search_estimated',
          cover_top_view_range = ?, competition_level = ?
        WHERE id = ?`
      ).run(coverCountEstimated, coverTopViewRange, competitionLevel, latestSnapshot.id);

      const updated = db.prepare('SELECT * FROM song_snapshots WHERE id = ?').get(latestSnapshot.id);
      res.json({ snapshot: updated, coverVideos: covers.map((c) => ({ ...c, viewCount: stats[c.videoId] ?? 0 })) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // カラオケ/オフボーカル音源の有無を調査する。①元動画の概要欄の記載 ②別動画としての検索、の2通りで確認する
  // （マサトの指摘、2026-07-29）。投稿価値スコアには今のところ組み込まず、表示のみ。
  router.post('/:id/karaoke-research', async (req, res) => {
    const song = db.prepare('SELECT * FROM songs WHERE id = ?').get(req.params.id);
    if (!song) {
      return res.status(404).json({ error: 'song not found' });
    }

    try {
      let found = false;
      let source = 'unknown';

      if (song.youtube_video_id) {
        const snippet = await getVideoSnippet(song.youtube_video_id);
        if (snippet && descriptionMentionsKaraoke(snippet.description)) {
          found = true;
          source = 'description_mention';
        }
      }

      let karaokeVideos = [];
      if (!found) {
        karaokeVideos = await searchKaraokeVideos(song.title, song.artist, 5);
        if (karaokeVideos.length > 0) {
          found = true;
          source = 'video_search';
        }
      }

      // 見つからなかった場合も「存在しない」と断定せず「今回の検索範囲では見つからなかった」として扱う
      // （Codexレビュー指摘、2026-07-29）。外部配布サイトや検索順位外の可能性は排除できないため。
      db.prepare(
        `UPDATE songs SET karaoke_available = ?, karaoke_source = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(found ? 'found' : 'search_no_result', found ? source : 'unknown', song.id);

      res.json({
        song: db.prepare('SELECT * FROM songs WHERE id = ?').get(song.id),
        karaokeVideos,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 最新snapshotの投稿価値スコアを計算して保存する。
  router.post('/:id/score', (req, res) => {
    const song = db.prepare('SELECT * FROM songs WHERE id = ?').get(req.params.id);
    if (!song) {
      return res.status(404).json({ error: 'song not found' });
    }

    const allSnapshots = db
      .prepare('SELECT * FROM song_snapshots WHERE song_id = ? ORDER BY searched_at ASC')
      .all(song.id);
    const latestSnapshot = allSnapshots[allSnapshots.length - 1];
    if (!latestSnapshot) {
      return res.status(400).json({ error: 'no snapshot found for this song; run /api/research/run first' });
    }

    const researchRun = db
      .prepare('SELECT * FROM research_runs WHERE id = ?')
      .get(latestSnapshot.research_run_id);

    // JP順位とUS順位は別の母集団なので、持続性（順位の安定性）はfetch_regionが揃っている
    // snapshotだけで判定する（Codexレビュー指摘、2026-07-29）。
    const sameRegionSnapshots = allSnapshots.filter((s) => s.fetch_region === latestSnapshot.fetch_region);

    const result = computePostValueScore(latestSnapshot, researchRun.top_n, sameRegionSnapshots);

    db.prepare(
      `UPDATE song_snapshots SET
        post_value_score = ?, post_value_breakdown = ?,
        valid_data_ratio = ?, ai_estimated_ratio = ?, missing_ratio = ?
      WHERE id = ?`
    ).run(
      result.postValueScore,
      JSON.stringify(result.breakdown),
      result.validDataRatio,
      result.aiEstimatedRatio,
      result.missingRatio,
      latestSnapshot.id
    );

    res.json({ songId: song.id, snapshotId: latestSnapshot.id, ...result });
  });

  return router;
}
