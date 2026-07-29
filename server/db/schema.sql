-- songs: 楽曲マスター（1曲1レコード、調査のたびに増えない）
CREATE TABLE IF NOT EXISTS songs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  -- fetch_region: どちらの急上昇リストから取得したか（事実）。JP急上昇には海外曲、US急上昇には英語以外の曲も混ざるため、
  -- region_categoryとは別に保持する（Codexレビュー指摘、2026-07-29）。
  fetch_region TEXT CHECK (fetch_region IN ('JP', 'US')),
  -- region_category: 「国内曲」「海外英語曲」という合意済みMVPの分類（推測）。fetch_regionから機械的に確定せず、
  -- 簡易ヒューリスティックで推測した上でunclassifiedを許容し、確実でない場合はMasato確認待ちとする。
  region_category TEXT NOT NULL DEFAULT 'unclassified' CHECK (region_category IN ('domestic', 'overseas_english', 'unclassified')),
  region_category_source TEXT CHECK (region_category_source IN ('heuristic', 'masato_input', 'unknown')),
  release_date TEXT,
  bpm REAL,
  bpm_source TEXT CHECK (bpm_source IN ('api_getsongbpm', 'masato_input', 'unknown')),
  key_of TEXT,
  key_source TEXT CHECK (key_source IN ('api_getsongbpm', 'masato_input', 'unknown')),
  genres TEXT, -- JSON配列文字列
  genre_source TEXT CHECK (genre_source IN ('api_getsongbpm', 'api_musicbrainz', 'masato_input', 'unknown')),
  related_work_tags TEXT, -- JSON配列文字列（アニメ・ドラマ等タイアップ）
  related_work_source TEXT CHECK (related_work_source IN ('ai_estimated', 'masato_input', 'unknown')),
  youtube_video_id TEXT UNIQUE,
  youtube_title_raw TEXT, -- YouTube動画タイトルの生データ（artist/title分割は推測のため参照用に保持）
  musicbrainz_id TEXT,
  getsongbpm_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- research_runs: 調査を1回実行するごとに1レコード
CREATE TABLE IF NOT EXISTS research_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at TEXT NOT NULL DEFAULT (datetime('now')),
  scope TEXT NOT NULL CHECK (scope IN ('domestic', 'overseas_english', 'both')),
  top_n INTEGER NOT NULL DEFAULT 20,
  notes TEXT
);

-- song_snapshots: 調査ごとの変動データ（上書きせず履歴として積み重ねる）
CREATE TABLE IF NOT EXISTS song_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  research_run_id INTEGER NOT NULL REFERENCES research_runs(id),
  song_id INTEGER NOT NULL REFERENCES songs(id),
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_song_snapshots_song_id ON song_snapshots(song_id);
CREATE INDEX IF NOT EXISTS idx_song_snapshots_research_run_id ON song_snapshots(research_run_id);
CREATE INDEX IF NOT EXISTS idx_songs_region_category ON songs(region_category);
