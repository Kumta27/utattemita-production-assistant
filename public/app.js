const STATUS_LABELS = {
  unconfirmed: '未確認',
  researched: '調査済み',
  strong_candidate: '有力候補',
  want_to_sing: '歌いたい',
  decided: '歌うと決定',
  on_hold: '保留',
  passed: '見送り',
};

const REGION_LABELS = {
  domestic: '国内',
  overseas_english: '海外英語',
  unclassified: '未分類',
};

const KARAOKE_LABELS = {
  found: 'あり',
  search_no_result: '今回は見つからず', // 「存在しない」の断定ではなく検索範囲内で未発見という意味（Codexレビュー指摘、2026-07-29）
  unknown: '未調査',
};

// 外部由来の文字列（曲名・アーティスト名・メモ等）をinnerHTMLへ直接埋め込むと、
// タイトルにHTML/スクリプトが含まれていた場合に予期しない実行が起きうる（Codexレビュー指摘、2026-07-29）。
function escapeHtml(value) {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ratioClass(ratio) {
  if (ratio == null) return '';
  if (ratio < 0.4) return 'ratio-low';
  if (ratio < 0.7) return 'ratio-mid';
  return 'ratio-high';
}

// 「順位」が何を基準にした順位なのかを表示する（国内/海外は急上昇、ボカロは期間内の累計再生数順で
// 基準が違うため、見間違いを防ぐ。マサトの指摘、2026-07-30）。
function rankBasisLabel(momentumBasisJson) {
  if (!momentumBasisJson) return '';
  let basis;
  try {
    basis = JSON.parse(momentumBasisJson);
  } catch {
    return '';
  }
  if (basis.rank_basis === 'recent_popularity') {
    const days = basis.rank_basis_window_days;
    return days ? `（累計再生数・${days}日以内）` : '（累計再生数）';
  }
  return '（急上昇）';
}

// 投稿から何日経っているか（歌ってみたは早くカバーするスピード感が大事なため、マサトの指摘、2026-07-30）。
function daysSincePublished(publishedAt) {
  if (!publishedAt) return null;
  const diffMs = Date.now() - new Date(publishedAt).getTime();
  return Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));
}

async function runResearch() {
  const isVocaloid = document.getElementById('vocaloidFilter').checked;
  const scope = isVocaloid ? 'vocaloid' : document.getElementById('scope').value;
  const topN = Number(document.getElementById('topN').value) || 10;
  const vocaloidWindowDays = Number(document.getElementById('vocaloidWindowDays').value);
  const statusEl = document.getElementById('researchStatus');
  statusEl.textContent = '調査中...';

  const res = await fetch('/api/research/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope, topN, vocaloidWindowDays }),
  });
  const data = await res.json();
  statusEl.textContent = res.ok ? `${data.count}曲を取得しました` : `エラー: ${data.error}`;
  await loadResults();
}

async function loadResults() {
  const res = await fetch('/api/research/latest');
  const rows = await res.json();
  const tbody = document.querySelector('#resultsTable tbody');
  tbody.innerHTML = '';

  for (const row of rows) {
    const tr = document.createElement('tr');
    const genres = row.genres ? JSON.parse(row.genres).map(escapeHtml).join('/') : '(未取得)';
    // VOCALOID/UTAU判定はジャンルAPIとは根拠が異なる独立属性なので、別枠で分かるように表示する
    // （Codexレビュー指摘、2026-07-29）。
    const vocalSynthNote = row.vocal_synth_name
      ? `<br /><span class="small">VOCALOID/UTAU: ${escapeHtml(row.vocal_synth_name)}（推測）</span>`
      : '';
    const bpmKey = `${escapeHtml(row.bpm ?? '未取得')} / ${escapeHtml(row.key_of ?? '未取得')}`;
    const score = row.post_value_score != null ? row.post_value_score : '-';
    const ratio = row.valid_data_ratio != null ? `${Math.round(row.valid_data_ratio * 100)}%` : '-';
    const regionLabel = REGION_LABELS[row.region_category] ?? row.region_category;
    // 国内/海外の分類はMasatoが確定する運用をやめ、参考情報としてのみ表示する
    // （マサトの実利用を経て、確定操作は不要と判断、2026-07-29）。
    const regionNote =
      row.region_category === 'unclassified'
        ? '<br /><span class="small">推測できず</span>'
        : row.region_category_source === 'heuristic'
          ? '<br /><span class="small">（推測）</span>'
          : '';

    const daysSince = daysSincePublished(row.youtube_published_at);
    const publishedLabel = row.youtube_published_at
      ? `${escapeHtml(row.youtube_published_at.slice(0, 10))}<br /><span class="small">${daysSince}日前</span>`
      : '未取得';

    tr.innerHTML = `
      <td>${escapeHtml(row.title)}<br /><span class="small">${escapeHtml(row.artist)}</span></td>
      <td>${regionLabel}${regionNote}</td>
      <td>${row.rank_in_trending ?? '-'}<br /><span class="small">${rankBasisLabel(row.momentum_basis)}</span></td>
      <td>${publishedLabel}</td>
      <td>${row.view_count?.toLocaleString() ?? '-'}</td>
      <td>${bpmKey}</td>
      <td>${genres}${vocalSynthNote}</td>
      <td><span class="score">${score}</span> <span class="${ratioClass(row.valid_data_ratio)}">(有効データ${ratio})</span></td>
      <td>
        <button data-action="analyze" data-song-id="${row.song_id}">詳しく分析</button>
        <div class="small analyze-error" data-song-id="${row.song_id}"></div>
        <select data-action="status" data-song-id="${row.song_id}" class="status-select">
          <option value="">候補に保存...</option>
          ${Object.entries(STATUS_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </td>
    `;
    tbody.appendChild(tr);
  }
}

async function postAndCheck(url, stepLabel) {
  const res = await fetch(url, { method: 'POST' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(`${stepLabel}に失敗: ${data.error ?? res.status}`);
  }
  return res.json();
}

// カバー動画・カラオケ調査は候補に保存した曲だけ個別に行う運用のため、ここではBPM/キー/ジャンルと
// スコアのみ（マサトの指摘: 比較検討中の全曲に高コストな検索をかけると無駄が多い、2026-07-29）。
async function analyzeSong(songId, buttonEl) {
  const errorEl = document.querySelector(`.analyze-error[data-song-id="${songId}"]`);
  errorEl.textContent = '';
  buttonEl.disabled = true;
  buttonEl.textContent = '分析中...';
  try {
    await postAndCheck(`/api/songs/${songId}/enrich`, 'BPM/キー/ジャンル取得');
    await postAndCheck(`/api/songs/${songId}/score`, 'スコア計算');
    await loadResults();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.color = '#b00';
  } finally {
    buttonEl.disabled = false;
    buttonEl.textContent = '詳しく分析';
  }
}

async function saveCandidateStatus(songId, status) {
  await fetch('/api/candidates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ songId, status }),
  });
  await loadCandidates();
}

// 候補曲データはタグ絞り込みのため一旦メモリに保持し、フィルター変更時は再取得せず再描画する。
let candidatesData = [];

function parseTags(row) {
  if (!row.tags) return [];
  try {
    return JSON.parse(row.tags);
  } catch {
    return [];
  }
}

// タグ絞り込みのselectを、実際に付いているタグの一覧から作り直す（選択中の値は維持する）。
function renderCandidateTagFilter() {
  const select = document.getElementById('candidateTagFilter');
  const current = select.value;
  const allTags = new Set();
  for (const row of candidatesData) {
    for (const tag of parseTags(row)) allTags.add(tag);
  }
  select.innerHTML = '<option value="">すべて</option>';
  for (const tag of Array.from(allTags).sort()) {
    const opt = document.createElement('option');
    opt.value = tag;
    opt.textContent = tag;
    select.appendChild(opt);
  }
  select.value = allTags.has(current) ? current : '';
}

// 候補に保存した曲だけ、カバー動画・カラオケ音源の有無を個別に調査するボタンを出す
// （マサトの指摘: 比較検討中の全曲ではなく、絞り込んだ候補だけ高コストな検索をかけたい、2026-07-29）。
function renderCandidates() {
  const filterTag = document.getElementById('candidateTagFilter').value;
  const tbody = document.querySelector('#candidatesTable tbody');
  tbody.innerHTML = '';

  for (const row of candidatesData) {
    const tags = parseTags(row);
    if (filterTag && !tags.includes(filterTag)) continue;

    const tr = document.createElement('tr');
    const score = row.post_value_score != null ? row.post_value_score : '-';
    const ratio = row.valid_data_ratio != null ? `${Math.round(row.valid_data_ratio * 100)}%` : '-';
    const coverLabel =
      row.cover_count_estimated != null
        ? `${row.cover_count_estimated} (${row.competition_level ?? '-'})`
        : '未調査';
    const karaokeLabel = escapeHtml(KARAOKE_LABELS[row.karaoke_available] ?? row.karaoke_available);

    tr.innerHTML = `
      <td>${escapeHtml(row.title)}<br /><span class="small">${escapeHtml(row.artist)}</span></td>
      <td>${escapeHtml(STATUS_LABELS[row.status] ?? row.status)}</td>
      <td><span class="score">${score}</span> <span class="${ratioClass(row.valid_data_ratio)}">(有効データ${ratio})</span></td>
      <td>
        ${coverLabel}<br />
        <button data-action="cover-research" data-song-id="${row.song_id}">カバー動画を調査</button>
      </td>
      <td>
        ${karaokeLabel}<br />
        <button data-action="karaoke-research" data-song-id="${row.song_id}">カラオケ音源を調査</button>
      </td>
      <td class="small candidate-error" data-song-id="${row.song_id}"></td>
      <td>
        <input type="text" class="tag-input" data-song-id="${row.song_id}"
          value="${escapeHtml(tags.join(', '))}" placeholder="タグ (カンマ区切り)" />
      </td>
      <td>${escapeHtml(row.memo ?? '')}</td>
      <td class="small">${escapeHtml(row.updated_at)}</td>
    `;
    tbody.appendChild(tr);
  }
}

async function loadCandidates() {
  const res = await fetch('/api/candidates');
  candidatesData = await res.json();
  renderCandidateTagFilter();
  renderCandidates();
}

async function saveCandidateTags(songId, rawValue) {
  const tags = rawValue
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  await fetch('/api/candidates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ songId, tags }),
  });
  await loadCandidates();
}

async function investigateCandidate(songId, action, buttonEl, label) {
  const errorEl = document.querySelector(`.candidate-error[data-song-id="${songId}"]`);
  errorEl.textContent = '';
  buttonEl.disabled = true;
  const originalText = buttonEl.textContent;
  buttonEl.textContent = '調査中...';
  try {
    await postAndCheck(`/api/songs/${songId}/${action}`, label);
    if (action === 'cover-research') {
      // カバー状況はスコアの需要/競合にも反映されるため、調査後は再計算する。
      await postAndCheck(`/api/songs/${songId}/score`, 'スコア再計算');
    }
    await loadCandidates();
    await loadResults();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.color = '#b00';
  } finally {
    buttonEl.disabled = false;
    buttonEl.textContent = originalText;
  }
}

document.getElementById('runResearch').addEventListener('click', runResearch);
// ボカロ音源検索は地域チャートとは別の検索方式なので、チェック中は「区分」選択を無効化して排他を明示し、
// 代わりに期間選択（累計再生数の集計期間）を有効化する
document.getElementById('vocaloidFilter').addEventListener('change', (e) => {
  document.getElementById('scope').disabled = e.target.checked;
  document.getElementById('vocaloidWindowDays').disabled = !e.target.checked;
});
document.getElementById('reloadResults').addEventListener('click', loadResults);
document.getElementById('reloadCandidates').addEventListener('click', loadCandidates);
document.getElementById('candidateTagFilter').addEventListener('change', renderCandidates);

document.querySelector('#resultsTable tbody').addEventListener('click', (e) => {
  if (e.target.dataset.action === 'analyze') {
    analyzeSong(e.target.dataset.songId, e.target);
  }
});
document.querySelector('#resultsTable tbody').addEventListener('change', (e) => {
  if (e.target.dataset.action === 'status' && e.target.value) {
    saveCandidateStatus(e.target.dataset.songId, e.target.value);
  }
});

document.querySelector('#candidatesTable tbody').addEventListener('click', (e) => {
  if (e.target.dataset.action === 'cover-research') {
    investigateCandidate(e.target.dataset.songId, 'cover-research', e.target, 'カバー動画リサーチ');
  }
  if (e.target.dataset.action === 'karaoke-research') {
    investigateCandidate(e.target.dataset.songId, 'karaoke-research', e.target, 'カラオケ音源調査');
  }
});
// タグ入力欄からフォーカスが外れたタイミングで保存する（1文字ごとの通信を避けるため）。
document.querySelector('#candidatesTable tbody').addEventListener('blur', (e) => {
  if (e.target.classList.contains('tag-input')) {
    saveCandidateTags(e.target.dataset.songId, e.target.value);
  }
}, true);

loadResults();
loadCandidates();
