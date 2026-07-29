import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VOCAL_SYNTH_NAMES = JSON.parse(
  readFileSync(path.join(__dirname, '..', 'data', 'vocal_synth_names.json'), 'utf-8')
);

// VOCALOID/UTAU/CeVIO等の曲は「feat. 可不」「シャルル/flower」のように表記されることが多く、
// #ボカロ ハッシュタグに頼ると取りこぼしが多い（マサトの実地観察、2026-07-29）。
// 既知の音源名リスト（server/data/vocal_synth_names.json、増えたら追記するだけでよい）で
// タイトルを検査する。知らない名前は検出できないだけで、壊れたり誤判定したりはしない。
export function detectVocalSynth(titleRaw) {
  if (!titleRaw) return { detected: false, matchedName: null };

  for (const name of VOCAL_SYNTH_NAMES) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(feat\\.?|ft\\.?|/|[(（])\\s*${escaped}`, 'i');
    if (pattern.test(titleRaw)) {
      return { detected: true, matchedName: name };
    }
  }
  return { detected: false, matchedName: null };
}
