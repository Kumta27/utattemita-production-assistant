# 歌ってみた制作アシスタント (Utattemita Production Assistant)

流行している楽曲を調査し、「歌ってみたとして投稿する価値が高い曲」を見つけるための選曲支援アプリ（開発中）。

単純な音楽ランキング一覧ではなく、急上昇度・歌ってみた需要・カバー競合状況・本人適性などを根拠データとともに比較し、選曲判断を支援することを目指しています。

## Status

現在Phase 0（データソースの技術的実現性調査）を終え、Phase 1（MVP開発）の準備段階です。

## Data Sources / Credits

- BPM, Key, Genre data powered by [GetSongBPM](https://getsongbpm.com)
- Trending video data via [YouTube Data API](https://developers.google.com/youtube/v3)
