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
