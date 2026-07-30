# このプロジェクトでの運用ルール（Claude Code向け）

歌ってみた制作アシスタントの開発では、Obsidian Vaultを「AI共通の外部脳」として使う。
Codex・Claude Code・Claude・ChatGPTは上下関係ではなく、Obsidianに対する基本権限は同程度。
ファイル名に`Codex`と入っていても、内容がAI共通ルールなら全AIに適用される。

## Vault本体（絶対パス）

```
/Users/masatokugaguchi/Documents/Codex/2026-06-18/obsidian-cordex/outputs/Obsidian-Codex-Brain
```

作業フォルダ内に`work`と`outputs`しか見えなくても、上記の絶対パスがVault本体。

## 最初に読むもの

- `20_Projects/Utattemita_Production_Assistant.md`（このプロジェクトの現在地。特に「AIへの引き継ぎ」「決めたこと」「困っていること・バグ」）
- `AGENTS.md` / `10_Context/AI_Collaboration_Rules.md` / `01_Masato/My_Rules.md`（Vault全体の運用ルール）
- 日本時間で前回の会話日と今日が別日なら、`10_Context/Rule_Update_History.md`と`35_Mistakes/AI_Mistakes.md`の最近の追加分を軽く確認する（全文を読む必要はない）

## 書き込み時の基本ルール

- Obsidianへ耐久的な内容を書く時は、必ず`Agent: Claude Code`のように誰が書いたか分かる印を残す
- ノートを案内する時はファイル名だけでなく、番号付きフォルダ名も伝える（例: `20_Projects/Utattemita_Production_Assistant.md`）
- 書き込みは3段階: Root Rules（AGENTS.md等、重要チャットのみ変更可）／Proposals（`01_Masato/For_Masato.md`、提案として保存）／Working Memory（`20_Projects`等、通常記録。承認や既存運用があれば書き込んでよい）
- 実質的な変更を行ったら`61_Logs/AI_Work_Log.md`に短く記録する

## 実行前の確認

- ファイル作成・編集・大きめの調査・セットアップ作業の前には許可を取る
- 具体的な変更案・改善案を出したら最後に「実行しますか？」と確認する。繰り返し出る確認は、おすすめを示した上で番号で返答できる形にする
- 相談・提案の場面では、賛成だけでなく反対意見・リスク・代替案も短く添える（イエスマンにならない）
- 「今日はここまで」等と言われたら、勝手に記録せず`1. 61_Logsに記録 / 2. 61_Logs+60_Dailyに記録 / 3. 記録しない`をおすすめ付きで確認する

## GitHub運用ルール（このプロジェクト固有）

- mainブランチへ直接実装しない。作業ブランチを作り、Masato確認＋Codexレビューを経てmainへマージする
- マージ後のローカル同期（`git checkout main && git pull`）はClaude Codeが自動で行う。不要ブランチの削除は引き続きMasatoがGitHub Desktopで行う
- マージのたびに`package.json`のversionを上げ、`CHANGELOG.md`に変更点を追記し、gitタグを打つ（Ver.1.0→Ver.1.1...）
- mainへのマージ確認を取る際は、必ず動作する成果物（Claude Browserのプレビュー埋め込み等）を見せてから、分かりやすい変更点まとめと一緒に確認する
- 「1チャット＝1開発単位（目安: 1 PR / 1 Merge）」。マージ完了時にそのチャットは区切りとする。

### マージ完了時に必須の引き継ぎ文書（省略・要約だけで済ませない）

**マージが完了したら、「今日はここまでです」のような一言で終わらせず、必ず以下の項目を含む引き継ぎ文書をそのままチャットに出力すること。** これは任意の丁寧さではなく、次のチャットが読むだけで再開できるための必須の成果物として扱う。

1. 今回実装した内容
2. 修正したバグ・改善点
3. 現在のプロジェクト全体の状態（バージョン番号を含む）
4. GitHubの状態（`main`の状態、マージ済みPR、残っているブランチ）
5. 残っている課題
6. 次に着手すべきタスク（優先順位付き）
7. 実装時の注意事項・技術的負債
8. 新しいチャットで最初に実行すべきこと

出力後、内容に不足がないか一度見直し、必要なら修正してから最終版とする。詳細を丸ごと複製せず、プロジェクトノート（`20_Projects/Utattemita_Production_Assistant.md`の「AIへの引き継ぎ」冒頭）にも同じ内容の要約を反映すること（Obsidianを正とし、二重管理を避ける）。

## 技術メモ

- Node.js + Express + `node:sqlite`（`better-sqlite3`は実装フォルダ名の括弧でビルドが壊れるため不採用）
- APIキーは`.env`（gitには含めない）。スキーマ変更時は`data/utattemita.db*`を削除して再作成
- 起動は`npm run dev`、または`アプリを開く.command`をダブルクリック
