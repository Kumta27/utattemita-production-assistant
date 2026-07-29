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

// JP急上昇には海外曲、US急上昇には非英語曲が混ざるため、fetch_regionだけで
// domestic/overseas_englishを確定しない（Codexレビュー指摘、2026-07-29）。
// あくまで簡易ヒューリスティック。自信が持てない場合はunclassifiedとし、Masato確認に委ねる。
const JAPANESE_CHAR_PATTERN = /[぀-ゟ゠-ヿ一-龯]/; // ひらがな/カタカナ/漢字
const NON_ASCII_PATTERN = /[^\x00-\x7f]/;

export function guessRegionCategory({ titleRaw, artist, fetchRegion }) {
  const combined = `${titleRaw} ${artist}`;
  const hasJapanese = JAPANESE_CHAR_PATTERN.test(combined);
  const hasNonAscii = NON_ASCII_PATTERN.test(combined);

  if (fetchRegion === 'JP' && hasJapanese) {
    return { regionCategory: 'domestic', source: 'heuristic' };
  }
  if (fetchRegion === 'US' && !hasNonAscii) {
    return { regionCategory: 'overseas_english', source: 'heuristic' };
  }
  // JP急上昇だが日本語を含まない（海外曲の可能性）、US急上昇だが非ASCII文字を含む（非英語の可能性）は
  // 誤分類リスクが高いため、確定させずMasato確認待ちにする。
  return { regionCategory: 'unclassified', source: 'unknown' };
}
