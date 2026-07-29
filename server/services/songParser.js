// YouTubeのタイトル表記は統一されていないため、あくまで簡易的な推測。
// 例: "Snow Man - グッタイム / THE FIRST TAKE" -> artist: Snow Man, title: グッタイム
// 分割できない場合はchannelTitleをartistの仮値として使い、要確認扱いにする。
export function parseArtistTitle(titleRaw, channelTitle) {
  const withoutChannelSuffix = titleRaw.split(' / ')[0].trim();

  const dashMatch = withoutChannelSuffix.match(/^(.+?)\s*[-–]\s*(.+)$/);
  if (dashMatch) {
    return {
      artist: dashMatch[1].trim(),
      title: dashMatch[2].trim(),
      parseConfidence: 'heuristic',
    };
  }

  return {
    artist: channelTitle,
    title: withoutChannelSuffix,
    parseConfidence: 'low_confidence_channel_fallback',
  };
}

// JP急上昇には海外曲、US急上昇には非英語曲（スペイン語・ローマ字韓国語等、ASCIIのみで表現できるものも多い）が
// 混ざるため、fetch_regionだけでdomestic/overseas_englishを確定しない（Codexレビュー指摘、2026-07-29）。
// 「ASCII文字だけ＝英語」も誤り（Codex 3回目レビュー指摘）なので、確信を持てる条件（JP取得＋日本語文字を含む）
// のときだけdomesticとし、それ以外はすべてunclassifiedとしてMasato確認に委ねる。
const JAPANESE_CHAR_PATTERN = /[぀-ゟ゠-ヿ一-龯]/; // ひらがな/カタカナ/漢字

export function guessRegionCategory({ titleRaw, artist, fetchRegion, vocalSynthDetected = false }) {
  const combined = `${titleRaw} ${artist}`;
  const hasJapanese = JAPANESE_CHAR_PATTERN.test(combined);

  if (fetchRegion === 'JP' && hasJapanese) {
    return { regionCategory: 'domestic', source: 'heuristic' };
  }
  // VOCALOID/UTAU曲はタイトルが英語表記だけでも日本発の楽曲であることがほとんどのため、
  // 音源名を検出できた場合はdomesticの根拠として使う（マサトの指摘、2026-07-29）。
  if (vocalSynthDetected) {
    return { regionCategory: 'domestic', source: 'heuristic' };
  }
  // overseas_englishへの自動確定は行わない。英語かどうかはASCII文字の有無だけでは判断できないため、
  // US急上昇の曲も含めて確信が持てない場合はunclassifiedとし、Masato確認に委ねる。
  return { regionCategory: 'unclassified', source: 'unknown' };
}
