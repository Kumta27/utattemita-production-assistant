// GetSongBPM: BPM/キー/ジャンルの取得。J-POPはヒット率が低いことをPhase 0で確認済み（要フォールバック）。
export async function lookupBpmKeyGenre(title, artist) {
  const apiKey = process.env.GETSONGBPM_API_KEY;
  if (!apiKey) {
    throw new Error('GETSONGBPM_API_KEY is not set');
  }

  const url = new URL('https://api.getsong.co/search/');
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('type', 'both');
  url.searchParams.set('lookup', `song:${title} artist:${artist}`);

  const res = await fetch(url);
  const data = await res.json();

  if (data.search?.error) {
    return null; // "no result" はエラーではなく単に未収録
  }
  if (!Array.isArray(data.search) || data.search.length === 0) {
    return null;
  }

  const top = data.search[0];
  return {
    bpm: top.tempo ? Number(top.tempo) : null,
    keyOf: top.key_of || null,
    genres: top.artist?.genres || null,
    getsongbpmId: top.id,
    source: 'api_getsongbpm',
  };
}
