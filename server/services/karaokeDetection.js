// 投稿者が動画の概要欄に「オフボーカルはこちら」等をリンク付きで書いていることが多い
// （マサトの指摘、2026-07-29）。タイトル検索だけでなく概要欄のテキストも確認する。
const KARAOKE_KEYWORDS = ['オフボーカル', 'off vocal', 'off-vocal', 'カラオケ', 'instrumental', 'inst.', 'インスト'];

export function descriptionMentionsKaraoke(description) {
  if (!description) return false;
  const lower = description.toLowerCase();
  return KARAOKE_KEYWORDS.some((kw) => lower.includes(kw.toLowerCase()));
}
