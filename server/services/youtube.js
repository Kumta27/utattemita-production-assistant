import { getVocalSynthNames, detectVocalSynth } from './vocalSynth.js';

const MUSIC_CATEGORY_ID = '10';

// YouTube APIはタイトル中の記号をHTMLエンティティで返すことがある（例: &#39; &quot; &amp;）。
// 表示・タイトル解析どちらにも影響するため、取得直後にデコードしておく。
const HTML_ENTITIES = { '&amp;': '&', '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>' };
function decodeHtmlEntities(text) {
  if (!text) return text;
  return text.replace(/&amp;|&#39;|&quot;|&lt;|&gt;/g, (entity) => HTML_ENTITIES[entity]);
}

// 曲のイメージを掴みやすくするためのサムネイル画像URL（マサトの指摘、2026-07-30）。
// defaultサイズ（120x90）は一覧表示に十分な大きさで、他サイズより取得できない動画が少ない。
function extractThumbnailUrl(snippet) {
  return snippet.thumbnails?.default?.url ?? snippet.thumbnails?.medium?.url ?? null;
}

// YouTube Data APIの急上昇（mostPopular）から音楽カテゴリのみ取得。
// 1回1unit（無料枠10,000units/日のうちごく僅か）。
export async function fetchTrendingMusic(regionCode, maxResults = 20) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet,statistics');
  url.searchParams.set('chart', 'mostPopular');
  url.searchParams.set('regionCode', regionCode);
  url.searchParams.set('videoCategoryId', MUSIC_CATEGORY_ID);
  url.searchParams.set('maxResults', String(maxResults));
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  return (data.items || []).map((item, index) => ({
    rank: index + 1,
    videoId: item.id,
    titleRaw: decodeHtmlEntities(item.snippet.title),
    channelTitle: decodeHtmlEntities(item.snippet.channelTitle),
    description: item.snippet.description || '',
    tags: item.snippet.tags || [],
    publishedAt: item.snippet.publishedAt,
    thumbnailUrl: extractThumbnailUrl(item.snippet),
    viewCount: Number(item.statistics?.viewCount ?? 0),
    likeCount: Number(item.statistics?.likeCount ?? 0),
  }));
}

// ボカロ/UTAU曲は#ボカロ 等のハッシュタグを付けない投稿者も多いため（マサトの実地観察、2026-07-29）、
// 既知の音源名リスト（vocal_synth_names.json、タイトル判定と同じ情報源）をそのまま検索クエリに使う。
// ただしYouTube検索はタイトル完全一致ではなく、IA/Rin/Len/Luka/flower/Una等は一般的な人名・単語
// としても使われるため、検索結果をそのまま採用すると無関係な動画が混ざる（Codexレビュー指摘、2026-07-29）。
// タイトルにdetectVocalSynthを再適用し、実際に音源名を含む動画だけを採用する。
// 直近N日・再生数順で、今の人気候補を拾う想定（あくまで「期間内の累計再生数順」であり「急上昇」ではない。
// 急上昇スコアには使わないこと。Codexレビュー指摘、2026-07-29）。期間を無制限にすると、
// 何年も前の定番曲（既にカバーが飽和している曲）ばかりが上位を占め、「早くカバーするスピード感」という
// 目的と相性が悪くなるため、必ず期間を区切って使う（マサトの指摘、2026-07-30）。
// quota消費: search.listは2026年6月のgranular quota移行後、Search Queries専用枠で1call=1unit。
// 既定上限は100calls/dayで、他のendpoint向け10,000units/dayとは別枠（Codexレビュー指摘、2026-07-30。
// 公式: https://developers.google.com/youtube/v3/determine_quota_cost）。
export async function searchVocaloidTrending(maxResults = 20, windowDays = 180) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const query = getVocalSynthNames().join('|');
  const publishedAfter = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000).toISOString();

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('q', query);
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoCategoryId', MUSIC_CATEGORY_ID);
  url.searchParams.set('order', 'viewCount');
  url.searchParams.set('publishedAfter', publishedAfter);
  url.searchParams.set('maxResults', '50'); // 検証で絞り込まれる分、取得できる上限まで多めに取る
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  // 検索でヒットしただけでは音源名を含む保証がないため、タイトルで再検証し、検出できたものだけ採用する。
  const verified = [];
  for (const item of data.items || []) {
    const titleRaw = decodeHtmlEntities(item.snippet.title);
    const vocalSynth = detectVocalSynth(titleRaw);
    if (vocalSynth.detected) {
      verified.push({ item, titleRaw, matchedName: vocalSynth.matchedName });
    }
  }

  const items = verified.slice(0, maxResults);
  const stats = await getVideoStatistics(items.map(({ item }) => item.id.videoId));

  return items.map(({ item, titleRaw, matchedName }, index) => ({
    rank: index + 1,
    videoId: item.id.videoId,
    titleRaw,
    channelTitle: decodeHtmlEntities(item.snippet.channelTitle),
    description: item.snippet.description || '',
    tags: [],
    publishedAt: item.snippet.publishedAt,
    thumbnailUrl: extractThumbnailUrl(item.snippet),
    viewCount: stats[item.id.videoId] ?? 0,
    likeCount: 0,
    vocalSynthMatchedName: matchedName,
    rankBasis: 'recent_popularity', // 急上昇順ではなく直近公開分の人気順であることを明示（スコア計算側で参照）
    rankBasisWindowDays: windowDays, // 表示側で「累計再生数・N日以内」と根拠を示すために保持
  }));
}

// カバー動画の検索用。search.listはSearch Queries専用枠で1call=1unit、既定上限100calls/day
// （他endpoint向け10,000units/dayとは別枠）のため、呼び出し側で候補曲に絞ってから使うこと
// （Codexレビュー指摘、2026-07-29／2026-07-30）。
export async function searchCoverVideos(songTitle, artist, maxResults = 10) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  // order=viewCountだと「関連性」より「再生数」が優先され、無関係な公式高再生動画が
  // 紛れ込むことが実データで判明したため、order=relevance（既定）を使う。
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('q', `${artist} ${songTitle} 歌ってみた`);
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoCategoryId', MUSIC_CATEGORY_ID);
  url.searchParams.set('maxResults', String(Math.min(maxResults * 3, 50))); // フィルタで減る分、多めに取得
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  // 「歌ってみた」文脈の動画かどうかをタイトルで最終フィルタ（公式MV等の誤ヒットを除外）。
  const COVER_KEYWORDS = ['歌ってみた', 'cover', 'covered by', 'カバー'];
  const items = (data.items || [])
    .filter((item) => {
      const title = item.snippet.title.toLowerCase();
      return COVER_KEYWORDS.some((kw) => title.includes(kw.toLowerCase()));
    })
    .slice(0, maxResults);

  return items.map((item) => ({
    videoId: item.id.videoId,
    title: decodeHtmlEntities(item.snippet.title),
    channelTitle: decodeHtmlEntities(item.snippet.channelTitle),
    publishedAt: item.snippet.publishedAt,
  }));
}

// カラオケ/オフボーカル音源の検索用（歌ってみた検索と同じくsearch.list、Search Queries専用枠で1call=1unit、既定100calls/day）。
export async function searchKaraokeVideos(songTitle, artist, maxResults = 10) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('q', `${artist} ${songTitle} カラオケ オフボーカル instrumental`);
  url.searchParams.set('type', 'video');
  url.searchParams.set('maxResults', String(Math.min(maxResults * 3, 50)));
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  const KARAOKE_KEYWORDS = ['カラオケ', 'オフボーカル', 'off vocal', 'off-vocal', 'instrumental'];
  const items = (data.items || [])
    .filter((item) => {
      const title = item.snippet.title.toLowerCase();
      return KARAOKE_KEYWORDS.some((kw) => title.includes(kw.toLowerCase()));
    })
    .slice(0, maxResults);

  return items.map((item) => ({
    videoId: item.id.videoId,
    title: decodeHtmlEntities(item.snippet.title),
    channelTitle: decodeHtmlEntities(item.snippet.channelTitle),
  }));
}

// 元動画の概要欄に「オフボーカルはこちら」等の記載がないか確認する用（1件1unitと安価）。
export async function getVideoSnippet(videoId) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('id', videoId);
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  const item = data.items?.[0];
  return item ? { description: item.snippet.description || '' } : null;
}

// videos.list(part=statistics)はID指定なら1unitで最大50件までまとめて取れる。
export async function getVideoStatistics(videoIds) {
  if (videoIds.length === 0) return {};
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/videos');
  url.searchParams.set('part', 'statistics');
  url.searchParams.set('id', videoIds.join(','));
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  const byId = {};
  for (const item of data.items || []) {
    byId[item.id] = Number(item.statistics?.viewCount ?? 0);
  }
  return byId;
}
