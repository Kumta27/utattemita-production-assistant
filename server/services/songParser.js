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
// 「ASCII文字だけ＝英語」も誤り（Codex 3回目レビュー指摘）。
// 一方、タイトル/アーティスト名に日本語文字が含まれることは、どの検索経由でも日本発の楽曲である
// 強い根拠になるため、fetchRegionに関わらずdomestic判定に使う（ボカロ検索などJP/US以外の
// 取得経路にも対応するための簡略化、2026-07-29）。
// 2026-07-29 追記: マサトの利用実績から、この分類自体の確定操作（Masato確認）はMVPでは不要と判断し、
// 参考情報としてのみ表示する運用に変更。分類ロジック自体は変えていない。
// 2026-07-30 追記（Codexレビュー指摘）: fetchRegion要件を外したことで、海外検索・ボカロ検索でも
// 日本語文字だけでdomestic推測が付く範囲が広がった（日本語カバー、海外制作者の日本語曲等の誤検出リスク）。
// 参考表示のみで済んでいる間は許容するが、region_categoryは検索結果の絞り込みやスコア計算には
// 使わないこと（server/services/scoring.jsは実際にこのフィールドを参照していない）。
const JAPANESE_CHAR_PATTERN = /[぀-ゟ゠-ヿ一-龯]/; // ひらがな/カタカナ/漢字

export function guessRegionCategory({ titleRaw, artist }) {
  const combined = `${titleRaw} ${artist}`;
  const hasJapanese = JAPANESE_CHAR_PATTERN.test(combined);

  if (hasJapanese) {
    return { regionCategory: 'domestic', source: 'heuristic' };
  }
  // overseas_englishへの自動確定は行わない。英語かどうかはASCII文字の有無だけでは判断できないため、
  // US急上昇の曲も含めて確信が持てない場合はunclassifiedとする。
  return { regionCategory: 'unclassified', source: 'unknown' };
}
