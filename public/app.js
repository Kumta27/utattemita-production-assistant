const STATUS_LABELS = {
  unconfirmed: '未確認',
  researched: '調査済み',
  strong_candidate: '有力候補',
  want_to_sing: '歌いたい',
  decided: '歌うと決定',
  on_hold: '保留',
  passed: '見送り',
};

function ratioClass(ratio) {
  if (ratio == null) return '';
  if (ratio < 0.4) return 'ratio-low';
  if (ratio < 0.7) return 'ratio-mid';
  return 'ratio-high';
}

async function runResearch() {
  const scope = document.getElementById('scope').value;
  const topN = Number(document.getElementById('topN').value) || 10;
  const statusEl = document.getElementById('researchStatus');
  statusEl.textContent = '調査中...';

  const res = await fetch('/api/research/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope, topN }),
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
    const genres = row.genres ? JSON.parse(row.genres).join('/') : '(未取得)';
    const bpmKey = `${row.bpm ?? '未取得'} / ${row.key_of ?? '未取得'}`;
    const score = row.post_value_score != null ? row.post_value_score : '-';
    const ratio = row.valid_data_ratio != null ? `${Math.round(row.valid_data_ratio * 100)}%` : '-';

    tr.innerHTML = `
      <td>${row.title}<br /><span class="small">${row.artist}</span></td>
      <td>${row.region_category === 'domestic' ? '国内' : '海外英語'}</td>
      <td>${row.rank_in_trending ?? '-'}</td>
      <td>${row.view_count?.toLocaleString() ?? '-'}</td>
      <td>${bpmKey}</td>
      <td>${genres}</td>
      <td>${row.cover_count_estimated ?? '未調査'} (${row.competition_level ?? '-'})</td>
      <td><span class="score">${score}</span> <span class="${ratioClass(row.valid_data_ratio)}">(有効データ${ratio})</span></td>
      <td>
        <button data-action="analyze" data-song-id="${row.song_id}">詳しく分析</button><br />
        <select data-action="status" data-song-id="${row.song_id}" class="status-select">
          <option value="">候補に保存...</option>
          ${Object.entries(STATUS_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </td>
    `;
    tbody.appendChild(tr);
  }
}

async function analyzeSong(songId, buttonEl) {
  buttonEl.disabled = true;
  buttonEl.textContent = '分析中...';
  try {
    await fetch(`/api/songs/${songId}/enrich`, { method: 'POST' });
    await fetch(`/api/songs/${songId}/cover-research`, { method: 'POST' });
    await fetch(`/api/songs/${songId}/score`, { method: 'POST' });
    await loadResults();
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

async function loadCandidates() {
  const res = await fetch('/api/candidates');
  const rows = await res.json();
  const tbody = document.querySelector('#candidatesTable tbody');
  tbody.innerHTML = '';

  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${row.title}<br /><span class="small">${row.artist}</span></td>
      <td>${STATUS_LABELS[row.status] ?? row.status}</td>
      <td>${row.memo ?? ''}</td>
      <td class="small">${row.updated_at}</td>
    `;
    tbody.appendChild(tr);
  }
}

document.getElementById('runResearch').addEventListener('click', runResearch);
document.getElementById('reloadResults').addEventListener('click', loadResults);
document.getElementById('reloadCandidates').addEventListener('click', loadCandidates);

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

loadResults();
loadCandidates();
