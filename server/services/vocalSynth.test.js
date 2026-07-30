import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectVocalSynth, getVocalSynthNames } from './vocalSynth.js';

test('「feat. 初音ミク」のような一般的な表記を検出する', () => {
  const result = detectVocalSynth('グッタイム feat. 初音ミク');
  assert.equal(result.detected, true);
  assert.equal(result.matchedName, '初音ミク');
});

test('スラッシュ区切り（シャルル/flower）のような表記も検出する', () => {
  const result = detectVocalSynth('シャルル/flower');
  assert.equal(result.detected, true);
  assert.equal(result.matchedName, 'flower');
});

test('短い音源名（IA）が無関係な単語の一部に誤一致しない', () => {
  // "Iann Dior"のような無関係な人名にIAが誤ヒットしないことを確認（Codexレビュー指摘、2026-07-29）。
  const result = detectVocalSynth('Iann Dior - Some Song');
  assert.equal(result.detected, false);
});

test('短い音源名（Rin/Len）が長い別名の一部に誤一致しない', () => {
  // "Rin"は"Ringo"などの一部に誤一致しやすいため、境界チェックが効いているか確認。
  const result = detectVocalSynth('feat. Ringo');
  assert.equal(result.detected, false);
});

test('音源名を含まないタイトルはdetected: falseを返す（壊れず未検出扱い）', () => {
  const result = detectVocalSynth('Blinding Lights');
  assert.equal(result.detected, false);
  assert.equal(result.matchedName, null);
});

test('getVocalSynthNamesは既知の音源名一覧を返す', () => {
  const names = getVocalSynthNames();
  assert.ok(names.includes('初音ミク'));
  assert.ok(names.length > 0);
});
