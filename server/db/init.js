import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// better-sqlite3（ネイティブビルドが必要）はフォルダ名に含まれる括弧でビルドが壊れるため、
// Node.js組み込みのnode:sqliteを使う（ビルド不要、Node 22.5+）。
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', '..', 'data', 'utattemita.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

export function getDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;'); // SQLiteは接続ごとに明示有効化しないとFK制約が効かない
  db.exec('PRAGMA journal_mode = WAL;');
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schema);
  return db;
}
