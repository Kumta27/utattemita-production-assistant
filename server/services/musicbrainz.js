// MusicBrainz: リリース日・（補助的に）ジャンルタグの取得。APIキー不要だが1秒1リクエストの制限あり。
const USER_AGENT = 'UtattemitaProductionAssistant/0.1 (personal use; contact via GitHub repo)';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function lookupReleaseInfo(title, artist) {
  const url = new URL('https://musicbrainz.org/ws/2/recording/');
  url.searchParams.set('query', `recording:${title} AND artist:${artist}`);
  url.searchParams.set('fmt', 'json');
  url.searchParams.set('limit', '1');

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  const data = await res.json();

  // レート制限（1秒1リクエスト）を守るため、呼び出し側が連続で叩く場合はこの関数の後にsleepすること
  await sleep(1000);

  const recording = data.recordings?.[0];
  if (!recording) {
    return null;
  }

  return {
    releaseDate: recording['first-release-date'] || null,
    musicbrainzId: recording.id,
    source: 'api_musicbrainz',
  };
}

// GetSongBPMにジャンルが無かった場合のみ呼ぶ想定（1秒1リクエスト制限のため無駄打ちを避ける）
export async function lookupGenreTags(musicbrainzId) {
  const url = new URL(`https://musicbrainz.org/ws/2/recording/${musicbrainzId}`);
  url.searchParams.set('inc', 'genres+tags');
  url.searchParams.set('fmt', 'json');

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  const data = await res.json();
  await sleep(1000);

  const genreNames = (data.genres || []).map((g) => g.name);
  const tagNames = (data.tags || []).map((t) => t.name);
  const combined = [...new Set([...genreNames, ...tagNames])];

  return combined.length > 0 ? { genres: combined, source: 'api_musicbrainz' } : null;
}
