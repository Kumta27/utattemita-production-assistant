import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessRegionCategory } from './songParser.js';

test('日本語文字を含むタイトルはdomesticと推測する', () => {
  const result = guessRegionCategory({ titleRaw: 'グッタイム', artist: 'Snow Man' });
  assert.equal(result.regionCategory, 'domestic');
  assert.equal(result.source, 'heuristic');
});

test('日本語文字がアーティスト名側だけにあってもdomesticと推測する', () => {
  const result = guessRegionCategory({ titleRaw: 'Lemon', artist: '米津玄師' });
  assert.equal(result.regionCategory, 'domestic');
});

test('日本語文字を含まないタイトルはunclassified（自動でoverseas_englishにはしない）', () => {
  // ASCII文字だけでは英語かどうか判断できないため確定させない（Codexレビュー指摘、2026-07-29）。
  const result = guessRegionCategory({ titleRaw: 'Blinding Lights', artist: 'The Weeknd' });
  assert.equal(result.regionCategory, 'unclassified');
  assert.equal(result.source, 'unknown');
});

test('非日本語・非ASCII文字（スペイン語等）もunclassifiedのまま', () => {
  const result = guessRegionCategory({ titleRaw: 'Despacito', artist: 'Luis Fonsi' });
  assert.equal(result.regionCategory, 'unclassified');
});
