import { getVocalSynthNames } from './vocalSynth.js';

const MUSIC_CATEGORY_ID = '10';

// YouTube APIはタイトル中の記号をHTMLエンティティで返すことがある（例: &#39; &quot; &amp;）。
// 表示・タイトル解析どちらにも影響するため、取得直後にデコードしておく。
const HTML_ENTITIES = { '&amp;': '&', '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>' };
function decodeHtmlEntities(text) {
  if (!text) return text;
  return text.replace(/&amp;|&#39;|&quot;|&lt;|&gt;/g, (entity) => HTML_ENTITIES[entity]);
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
    viewCount: Number(item.statistics?.viewCount ?? 0),
    likeCount: Number(item.statistics?.likeCount ?? 0),
  }));
}

// ボカロ/UTAU曲は#ボカロ 等のハッシュタグを付けない投稿者も多いため（マサトの実地観察、2026-07-29）、
// 既知の音源名リスト（vocal_synth_names.json、タイトル判定と同じ情報源）をそのまま検索クエリに使う。
// 直近180日・再生数順で、今狙い目の急上昇ボカロ曲を拾う想定。100unit/回。
export async function searchVocaloidTrending(maxResults = 20) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const query = getVocalSynthNames().join('|');
  const publishedAfter = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('q', query);
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoCategoryId', MUSIC_CATEGORY_ID);
  url.searchParams.set('order', 'viewCount');
  url.searchParams.set('publishedAfter', publishedAfter);
  url.searchParams.set('maxResults', String(Math.min(maxResults * 2, 50)));
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  const items = (data.items || []).slice(0, maxResults);
  const stats = await getVideoStatistics(items.map((item) => item.id.videoId));

  return items.map((item, index) => ({
    rank: index + 1,
    videoId: item.id.videoId,
    titleRaw: decodeHtmlEntities(item.snippet.title),
    channelTitle: decodeHtmlEntities(item.snippet.channelTitle),
    description: item.snippet.description || '',
    tags: [],
    publishedAt: item.snippet.publishedAt,
    viewCount: stats[item.id.videoId] ?? 0,
    likeCount: 0,
  }));
}

// カバー動画の検索用（100unit/回と高コストなので、呼び出し側で上位候補のみに絞ること）。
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

// カラオケ/オフボーカル音源の検索用（歌ってみた検索と同じく100unit/回）。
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
