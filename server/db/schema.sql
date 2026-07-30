-- 注意: このファイルはCREATE TABLE IF NOT EXISTSのみで、既存テーブルへの列追加（ALTER TABLE）は行わない。
-- スキーマを変更した場合、開発中は`data/utattemita.db`ごと削除してから再作成すること（マイグレーション未実装、Codexレビュー指摘、2026-07-29）。

-- songs: 楽曲マスター（1曲1レコード、調査のたびに増えない）
CREATE TABLE IF NOT EXISTS songs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  -- region_category: 「国内曲」「海外英語曲」という合意済みMVPの分類（推測、曲自体の属性）。
  -- 取得元地域（fetch_region）は同じ曲でもJP/US両方の急上昇に登場しうる調査ごとの属性のためsong_snapshots側に持たせる（Codexレビュー指摘、2026-07-29）。
  -- 簡易ヒューリスティックで推測した上でunclassifiedを許容し、確実でない場合はMasato確認待ちとする。一度ついた推測は、より確実な推測でのみ上書きする（unclassifiedへの後退はしない）。
  region_category TEXT NOT NULL DEFAULT 'unclassified' CHECK (region_category IN ('domestic', 'overseas_english', 'unclassified')),
  region_category_source TEXT CHECK (region_category_source IN ('heuristic', 'masato_input', 'unknown')),
  release_date TEXT,
  bpm REAL,
  bpm_source TEXT CHECK (bpm_source IN ('api_getsongbpm', 'masato_input', 'unknown')),
  key_of TEXT,
  key_source TEXT CHECK (key_source IN ('api_getsongbpm', 'masato_input', 'unknown')),
  genres TEXT, -- JSON配列文字列（GetSongBPM/MusicBrainz/Masato入力のみ。VOCALOID/UTAU判定は根拠が異なるため別列で持つ）
  genre_source TEXT CHECK (genre_source IN ('api_getsongbpm', 'api_musicbrainz', 'masato_input', 'unknown')),
  related_work_tags TEXT, -- JSON配列文字列（アニメ・ドラマ等タイアップ）
  related_work_source TEXT CHECK (related_work_source IN ('ai_estimated', 'masato_input', 'unknown')),
  -- vocal_synth_name: 検出した音源名（例: flower、可不）。ジャンル配列と混ぜるとsourceが1つに潰れて
  -- 「API実測」と誤解されるため独立列にする（Codexレビュー指摘、2026-07-29）。国内/海外分類の根拠にはしない
  -- （VOCALOID/UTAUは日本発の文化だが海外制作者の英語曲も実在するため）。
  vocal_synth_name TEXT,
  vocal_synth_source TEXT CHECK (vocal_synth_source IN ('heuristic', 'masato_input', 'unknown')),
  -- karaoke_available: カラオケ/オフボーカル音源の有無。歌ってみた制作の実務的な前提条件のため
  -- BPM/キーと同様、曲自体の安定した性質としてsongs側に持つ（マサトの指摘、2026-07-29）。
  -- 'search_no_result'は「存在しないと確認できた」ではなく「今回の検索範囲では見つからなかった」の意味
  -- （Codexレビュー指摘、2026-07-29）。
  karaoke_available TEXT DEFAULT 'unknown' CHECK (karaoke_available IN ('found', 'search_no_result', 'unknown')),
  karaoke_source TEXT CHECK (karaoke_source IN ('description_mention', 'video_search', 'masato_input', 'unknown')),
  youtube_video_id TEXT UNIQUE,
  youtube_title_raw TEXT, -- YouTube動画タイトルの生データ（artist/title分割は推測のため参照用に保持）
  -- youtube_published_at: 動画がYouTubeに投稿された日時。原曲投稿からどれだけ早くカバーを出せたかという
  -- 「歌ってみたのスピード感」の判断材料になるため保存する（マサトの指摘、2026-07-30）。
  -- release_date（MusicBrainz等の公式リリース日）とは別物として扱う。
  youtube_published_at TEXT,
  thumbnail_url TEXT, -- サムネイル画像URL（曲のイメージを掴みやすくするため、マサトの指摘、2026-07-30）
  musicbrainz_id TEXT,
  getsongbpm_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- research_runs: 調査を1回実行するごとに1レコード
CREATE TABLE IF NOT EXISTS research_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at TEXT NOT NULL DEFAULT (datetime('now')),
  scope TEXT NOT NULL CHECK (scope IN ('domestic', 'overseas_english', 'both', 'vocaloid')),
  top_n INTEGER NOT NULL DEFAULT 20,
  notes TEXT
);

-- song_snapshots: 調査ごとの変動データ（上書きせず履歴として積み重ねる）
CREATE TABLE IF NOT EXISTS song_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  research_run_id INTEGER NOT NULL REFERENCES research_runs(id),
  song_id INTEGER NOT NULL REFERENCES songs(id),
  fetch_region TEXT CHECK (fetch_region IN ('JP', 'US')), -- この調査回でどちらの急上昇リストから見つかったか（事実）
  rank_in_trending INTEGER,
  view_count INTEGER,
  growth_rate REAL,
  momentum_score REAL,
  momentum_basis TEXT, -- JSON
  cover_count_estimated INTEGER,
  cover_count_confidence TEXT CHECK (cover_count_confidence IN ('measured', 'search_estimated', 'insufficient_data')),
  cover_top_view_range TEXT,
  competition_level TEXT,
  sustainability_status TEXT CHECK (sustainability_status IN ('sustained', 'temporary_spike', 'pending')),
  difficulty_overall REAL,
  difficulty_range REAL,
  difficulty_rhythm REAL,
  difficulty_pronunciation REAL,
  difficulty_source TEXT DEFAULT 'ai_estimated',
  masato_fit_range REAL,
  masato_fit_language REAL,
  masato_fit_genre_expression REAL,
  masato_fit_interest REAL,
  masato_fit_source TEXT DEFAULT 'ai_estimated',
  post_value_score REAL,
  post_value_breakdown TEXT, -- JSON
  valid_data_ratio REAL,
  ai_estimated_ratio REAL,
  missing_ratio REAL,
  recommended_timing TEXT,
  searched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- candidates: Masatoが保存を選んだ候補曲のみ
CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id INTEGER NOT NULL UNIQUE REFERENCES songs(id),
  status TEXT NOT NULL DEFAULT 'unconfirmed' CHECK (
    status IN ('unconfirmed', 'researched', 'strong_candidate', 'want_to_sing', 'decided', 'on_hold', 'passed')
  ),
  masato_feedback TEXT,
  memo TEXT,
  -- tags: マサトが候補曲を自分で整理するための自由入力タグ（JSON配列文字列、例: ["ボカロ","ジャズ"]）。
  -- songs.genres（GetSongBPM/MusicBrainzの自動取得ジャンル）とは目的が異なるため別列にする（2026-07-30）。
  tags TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_song_snapshots_song_id ON song_snapshots(song_id);
CREATE INDEX IF NOT EXISTS idx_song_snapshots_research_run_id ON song_snapshots(research_run_id);
CREATE INDEX IF NOT EXISTS idx_songs_region_category ON songs(region_category);
