const MUSIC_CATEGORY_ID = '10';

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
    titleRaw: item.snippet.title,
    channelTitle: item.snippet.channelTitle,
    description: item.snippet.description || '',
    tags: item.snippet.tags || [],
    publishedAt: item.snippet.publishedAt,
    viewCount: Number(item.statistics?.viewCount ?? 0),
    likeCount: Number(item.statistics?.likeCount ?? 0),
  }));
}

// カバー動画の検索用（100unit/回と高コストなので、呼び出し側で上位候補のみに絞ること）。
export async function searchCoverVideos(songTitle, artist, maxResults = 10) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY is not set');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('q', `${artist} ${songTitle} 歌ってみた`);
  url.searchParams.set('type', 'video');
  url.searchParams.set('videoCategoryId', MUSIC_CATEGORY_ID);
  url.searchParams.set('order', 'viewCount');
  url.searchParams.set('maxResults', String(maxResults));
  url.searchParams.set('key', apiKey);

  const res = await fetch(url);
  const data = await res.json();

  if (data.error) {
    throw new Error(`YouTube API error: ${data.error.message}`);
  }

  return (data.items || []).map((item) => ({
    videoId: item.id.videoId,
    title: item.snippet.title,
    channelTitle: item.snippet.channelTitle,
    publishedAt: item.snippet.publishedAt,
  }));
}
