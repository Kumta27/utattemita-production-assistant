# 歌ってみた制作アシスタント (Utattemita Production Assistant)

流行している楽曲を調査し、「歌ってみたとして投稿する価値が高い曲」を見つけるための選曲支援アプリ（開発中）。

単純な音楽ランキング一覧ではなく、急上昇度・歌ってみた需要・カバー競合状況・本人適性などを根拠データとともに比較し、選曲判断を支援することを目指しています。

## Status

Phase 1 MVP完成（Ver.1.0）。詳細な変更履歴は [CHANGELOG.md](./CHANGELOG.md) を参照。マージのたびにバージョンを上げ、CHANGELOGへ追記する運用。

## セットアップ

必要環境: Node.js 22.13.0以上（`node:sqlite`が`--experimental-sqlite`フラグ無しで使えるバージョン）

```bash
npm install
cp .env.example .env   # YOUTUBE_API_KEY / GETSONGBPM_API_KEY を記入
npm run dev
```

起動後、`http://localhost:3000/api/health` でサーバーとDBの初期化状態、APIキーの読み込み状況を確認できます。

**普段の起動（2回目以降）**: `アプリを開く.command` をダブルクリックすると、サーバー起動とブラウザでの表示を自動で行います。ウィンドウを閉じると停止します。

**スキーマを更新した場合**: マイグレーション未実装のため、`data/utattemita.db`（`.db-shm`/`.db-wal`含む）を削除してから起動し直してください。開発中はDBデータを破棄できる前提です。

## 技術構成

- Node.js + Express（サーバー）
- SQLite（[node:sqlite](https://nodejs.org/api/sqlite.html) 組み込みモジュールを使用。フォルダ名に含まれる括弧でネイティブビルドが壊れるため、ビルド不要な組み込み版を採用）
- 素のHTML/CSS/JS（画面）

データモデルは `server/db/schema.sql` を参照。

## Data Sources / Credits

- BPM, Key, Genre data powered by [GetSongBPM](https://getsongbpm.com)
- Trending video data via [YouTube Data API](https://developers.google.com/youtube/v3)
