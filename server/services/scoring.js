// 投稿価値スコア（100点満点）の計算。
//
// v0.1のヒューリスティックであることに注意: 各配点の正規化式は初回実装の仮ロジックで、
// 実際の調査データが溜まってから係数を調整する前提。
//
// 配点（合意済み）: 急上昇度20 / 直近の勢い20 / 歌ってみた需要20 / 競合状況15 / Masato適性15 / 持続性10
// Masato適性・歌唱難易度のAI推定は未実装（別途AI API連携が必要）のため、常に欠損データとして扱う。
// 欠損項目は0点で埋めず、取得できた項目の配点合計に対する加重平均で正規化する。

const WEIGHTS = {
  breakout: 20, // 急上昇度
  momentum: 20, // 直近の勢い
  demand: 20, // 歌ってみた需要
  competition: 15, // 競合状況
  masatoFit: 15, // Masato適性（未実装）
  sustainability: 10, // 持続性
};

function clip(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function scoreBreakout(snapshot, topN) {
  // fetch_regionがnull（例: ボカロ検索は「直近180日の人気順」であり急上昇順ではない）の場合、
  // rank_in_trendingを急上昇度の根拠にしない。急上昇性を測るには同じ検索の再訪問によるgrowth_rate
  // （momentumスコア）を使う（Codexレビュー指摘、2026-07-29: 初回は人気候補として扱い、
  // 履歴ができてから勢いを評価する、という既存の「予測でなく実績ベース」方針に合わせる）。
  if (snapshot.fetch_region == null) return null;
  if (snapshot.rank_in_trending == null) return null;
  return clip(((topN - snapshot.rank_in_trending + 1) / topN) * 100, 0, 100);
}

function scoreMomentum(snapshot) {
  if (snapshot.growth_rate == null) return null; // 初回調査は比較対象が無いため欠損扱い
  return clip(50 + snapshot.growth_rate * 500, 0, 100);
}

function scoreDemand(snapshot) {
  if (snapshot.cover_count_estimated == null || !snapshot.cover_top_view_range) return null;
  const topViewCount = Number(snapshot.cover_top_view_range.split('-')[1] ?? 0);
  // 上位カバー動画の再生数を対数スケールで0-100に正規化（100万再生で概ね満点付近）
  return clip((Math.log10(topViewCount + 1) / 6) * 100, 0, 100);
}

function scoreCompetition(snapshot) {
  if (snapshot.cover_count_estimated == null) return null;
  // カバーが少ないほど高スコア（需要があるのにカバーが少ない=狙い目、という側面はdemandとの組み合わせで表現される）
  return clip(100 - snapshot.cover_count_estimated * 10, 0, 100);
}

function scoreSustainability(allSnapshotsForSong) {
  if (allSnapshotsForSong.length < 2) return null; // 判定保留（履歴不足）
  const ranks = allSnapshotsForSong.map((s) => s.rank_in_trending).filter((r) => r != null);
  if (ranks.length < 2) return null;
  const rankChange = ranks[ranks.length - 1] - ranks[0]; // 正=順位が下がった(悪化)
  return clip(100 - Math.abs(rankChange) * 5, 0, 100);
}

export function computePostValueScore(snapshot, topN, allSnapshotsForSong) {
  const scores = {
    breakout: scoreBreakout(snapshot, topN),
    momentum: scoreMomentum(snapshot),
    demand: scoreDemand(snapshot),
    competition: scoreCompetition(snapshot),
    masatoFit: null, // 未実装（AI API連携待ち）
    sustainability: scoreSustainability(allSnapshotsForSong),
  };

  let weightedSum = 0;
  let availableWeight = 0;
  const breakdown = {};

  for (const [key, weight] of Object.entries(WEIGHTS)) {
    const score = scores[key];
    breakdown[key] = { score, weight, available: score != null };
    if (score != null) {
      weightedSum += score * weight;
      availableWeight += weight;
    }
  }

  const validDataRatio = availableWeight / 100;
  const postValueScore = availableWeight > 0 ? weightedSum / availableWeight : null;

  return {
    postValueScore: postValueScore != null ? Math.round(postValueScore * 10) / 10 : null,
    breakdown,
    validDataRatio: Math.round(validDataRatio * 100) / 100,
    missingRatio: Math.round((1 - validDataRatio) * 100) / 100,
    aiEstimatedRatio: 0, // masato_fit等のAI推定が実装されるまでは常に0
  };
}
