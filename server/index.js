import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db/init.js';
import { researchRouter } from './routes/research.js';
import { songsRouter } from './routes/songs.js';
import { candidatesRouter } from './routes/candidates.js';
import { exportRouter } from './routes/export.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const db = getDb();

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api/research', researchRouter(db));
app.use('/api/songs', songsRouter(db));
app.use('/api/candidates', candidatesRouter(db));
app.use('/api/export', exportRouter(db));

// 起動確認用: DBが初期化できているか、必要なAPIキーが読み込めているかを返す
app.get('/api/health', (req, res) => {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map((row) => row.name);

  res.json({
    status: 'ok',
    db_tables: tables,
    youtube_api_key_loaded: Boolean(process.env.YOUTUBE_API_KEY),
    getsongbpm_api_key_loaded: Boolean(process.env.GETSONGBPM_API_KEY),
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Utattemita Production Assistant server running at http://localhost:${PORT}`);
});
