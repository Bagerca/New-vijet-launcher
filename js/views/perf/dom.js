// ФАЙЛ: js/views/perf/dom.js
/* ФАЙЛ: js/views/perf/dom.js — v1
* ТОЧЕЧНЫЕ DOM-АПДЕЙТЕРЫ. Единственный модуль экрана, который пишет в документ.
* Все функции.guard'ят отсутствующие узлы и трогают DOM только при изменении
* значения/сигнатуры — инструмент сам обязан быть дешёвым.
*/
import { BARS, LOAD_WARN } from './constants.js';
import { ic, esc, n1, int, dash, fmtTime } from './format.js';

export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}

export function setTile(id, value, sub, tone) {
  setText(`pf-v-${id}`, value);
  if (sub !== undefined) setText(`pf-s-${id}`, sub);
  if (tone) {
    const el = document.querySelector(`[data-pf-tile="${id}"]`);
    if (el) el.className = `pf-tile is-${tone}`;
  }
}

/** mode: 'on' | 'off' | 'idle'. */
export function setLive(mode, text) {
  const live = document.getElementById('pf-live');
  if (live) live.className = `pf-live is-${mode}`;
  setText('pf-live-text', text);
}

export function setHint(text) { setText('pf-hint', text); }
export function setPoll(text) { setText('pf-l-poll', text); }

export function renderChart(series) {
  const chart = document.getElementById('pf-chart');
  if (!chart || !series) return;
  const bars = chart.children;
  const out = Array.isArray(series.out) ? series.out : [];
  const inc = Array.isArray(series.in) ? series.in : [];
  const count = Math.min(BARS, out.length);
  let max = 1;
  for (let i = 0; i < count; i++) {
    if (out[i] > max) max = out[i];
    if (inc[i] > max) max = inc[i];
  }
  setText('pf-scale', `макс: ${max}/с`);
  for (let i = 0; i < BARS; i++) {
    const srcIndex = count - BARS + i;
    const bar = bars[i];
    if (!bar) continue;
    const o = srcIndex >= 0 ? (out[srcIndex] || 0) : 0;
    const n = srcIndex >= 0 ? (inc[srcIndex] || 0) : 0;
    const oh = Math.max(o > 0 ? 0.03 : 0, o / max);
    const nh = Math.max(n > 0 ? 0.03 : 0, n / max);
    const outEl = bar.children[0];
    const inEl = bar.children[1];
    if (outEl) outEl.style.transform = `scaleY(${oh.toFixed(3)})`;
    if (inEl) inEl.style.transform = `scaleY(${nh.toFixed(3)})`;
  }
}

export function renderTable(elId, emptyId, rows, totalId, total) {
  const el = document.getElementById(elId);
  const empty = document.getElementById(emptyId);
  if (!el) return;
  if (empty) empty.classList.toggle('is-hidden', rows.length > 0);
  if (totalId) setText(totalId, int(total));
  const max = rows.reduce((m, r) => Math.max(m, r.value), 1);
  const html = rows.map(r => `
<div class="pf-row">
<span class="pf-row-name" title="${esc(r.name)}">${esc(r.name)}</span>
<span class="pf-row-bar"><i style="transform:scaleX(${(r.value / max).toFixed(3)})"></i></span>
<span class="pf-row-val">${int(r.value)}</span>
<span class="pf-row-share">${esc(r.share)}</span>
</div>`).join('');
  if (el.dataset.sig !== html) {
    el.dataset.sig = html;
    el.innerHTML = html;
  }
}

export function renderProbes(rows, supported) {
  const el = document.getElementById('pf-probes');
  const empty = document.getElementById('pf-probes-empty');
  if (!el) return;
  if (empty) empty.classList.toggle('is-hidden', rows.length > 0);
  setText('pf-probe-count', `${rows.length} с зондом`);
  setText('pf-probe-support', `longtask: ${supported === null ? '—' : (supported ? 'есть' : 'нет')}`);
  const maxLoad = rows.reduce((m, r) => Math.max(m, r.load || 0), 1);
  const html = rows.map(r => `
<div class="pf-probe-row ${r.stale ? 'is-stale' : ''} ${(r.load || 0) >= LOAD_WARN ? 'is-hot' : ''}">
<span class="pf-probe-name" title="${esc(r.key)}">${esc(r.id)}<em>${esc(r.source)}</em></span>
<span class="pf-row-bar"><i style="transform:scaleX(${((r.load || 0) / maxLoad).toFixed(3)})"></i></span>
<span class="pf-probe-load">${r.load === null ? '—' : n1(r.load)}</span>
<span class="pf-probe-num ${(r.anims || 0) >= 60 ? 'is-warn' : ''}">${dash(r.anims)}</span>
<span class="pf-probe-num">${dash(r.nodes)}</span>
<span class="pf-probe-num">${r.heapMb === null ? '—' : n1(r.heapMb)}</span>
</div>`).join('');
  if (el.dataset.sig !== html) {
    el.dataset.sig = html;
    el.innerHTML = html;
  }
  const animsTotal = rows.reduce((s, r) => s + (r.anims || 0), 0);
  const loadMax = rows.reduce((m, r) => Math.max(m, r.load === null ? 0 : r.load), 0);
  setText('pf-l-anims', rows.some(r => r.anims !== null) ? int(animsTotal) : '—');
  setText('pf-l-load', rows.some(r => r.load !== null) ? `${n1(loadMax)}%` : '—');
}

export function setLauncher({ count, rate, obs, fps }) {
  setText('pf-l-count', int(count));
  setText('pf-l-rate', n1(rate));
  setText('pf-l-obs', String(obs));
  setText('pf-l-fps', fps === null ? '—' : String(fps));
}

export function renderFindings(list) {
  const el = document.getElementById('pf-findings');
  if (!el) return;
  const html = list.map(f => `
<div class="pf-finding is-${f.tone}">
<span class="pf-finding-ic">${ic(f.tone === 'ok' ? 'check' : 'alertTriangle')}</span>
<span>${esc(f.text)}</span>
</div>`).join('');
  if (el.dataset.sig !== html) {
    el.dataset.sig = html;
    el.innerHTML = html;
  }
}

export function renderReports(reports) {
  const el = document.getElementById('pf-reports');
  const cmp = document.getElementById('pf-compare');
  if (!el) return;

  const card = (slot) => {
    const r = reports[slot];
    if (!r) {
      return `<div class="pf-report is-empty"><span class="pf-report-slot">${slot}</span><div class="pf-report-empty">Слот пуст. Снимите замер и нажмите «Сохранить в ${slot}».</div></div>`;
    }
    return `
<div class="pf-report">
<div class="pf-report-head"><span class="pf-report-slot">${slot}</span><span class="pf-report-time">${esc(fmtTime(r.ts))} · ${r.durationSec} с</span></div>
<div class="pf-report-grid">
<span>Вход</span><b>${n1(r.inRate)}/с</b>
<span>Доставки</span><b>${n1(r.outRate)}/с</b>
<span>Усиление</span><b>×${n1(r.amp)}</b>
<span>CPU</span><b>${n1(r.cpuAvg)}%</b>
<span>RSS</span><b>${n1(r.rssMb)} МБ</b>
<span>Лаунчер</span><b>${n1(r.launcherRate)}/с</b>
<span>Анимаций (макс)</span><b>${dash(r.animsMax)}</b>
<span>Нагрузка (макс)</span><b>${r.loadMax === null ? '—' : n1(r.loadMax) + '%'}</b>
</div>
<button class="pf-btn pf-btn-ghost pf-btn-sm" type="button" data-pf-copy-slot="${slot}">${ic('copy')} Копировать отчёт ${slot}</button>
</div>`;
  };

  el.innerHTML = card('A') + card('B');

  if (!reports.A || !reports.B) {
    if (cmp) cmp.innerHTML = '';
    return;
  }

  const rows = [
    ['Доставки/с', reports.A.outRate, reports.B.outRate],
    ['Усиление', reports.A.amp, reports.B.amp],
    ['Вход/с', reports.A.inRate, reports.B.inRate],
    ['CPU %', reports.A.cpuAvg, reports.B.cpuAvg],
    ['RSS МБ', reports.A.rssMb, reports.B.rssMb],
    ['Лаунчер/с', reports.A.launcherRate, reports.B.launcherRate],
    ['Анимаций (макс)', reports.A.animsMax, reports.B.animsMax],
    ['Нагрузка виджетов (макс)', reports.A.loadMax, reports.B.loadMax]
  ];

  if (cmp) cmp.innerHTML = `
<div class="pf-cmp-title">Сравнение A → B</div>
<div class="pf-cmp">
${rows.map(([label, a, b]) => {
  if (a === null || a === undefined || b === null || b === undefined) {
    return `<div class="pf-cmp-row is-flat">
<span class="pf-cmp-name">${esc(label)}</span>
<span class="pf-cmp-a">${a === null || a === undefined ? '—' : n1(a)}</span>
<span class="pf-cmp-arrow">→</span>
<span class="pf-cmp-b">${b === null || b === undefined ? '—' : n1(b)}</span>
<span class="pf-cmp-delta">нет данных</span>
</div>`;
  }
  const delta = (Number(b) || 0) - (Number(a) || 0);
  const pct = a ? (delta / a * 100) : 0;
  const cls = Math.abs(pct) < 1 ? 'is-flat' : (delta < 0 ? 'is-good' : 'is-bad');
  const sign = delta > 0 ? '+' : '';
  return `<div class="pf-cmp-row ${cls}">
<span class="pf-cmp-name">${esc(label)}</span>
<span class="pf-cmp-a">${n1(a)}</span>
<span class="pf-cmp-arrow">→</span>
<span class="pf-cmp-b">${n1(b)}</span>
<span class="pf-cmp-delta">${sign}${n1(delta)} (${sign}${Math.round(pct)}%)</span>
</div>`;
}).join('')}
</div>`;
}

/** Состояние кнопки замера и прогресс-полосы. */
export function setMeasureUI(busy, duration) {
  const wrap = document.getElementById('pf-progress');
  if (wrap) wrap.classList.toggle('is-hidden', !busy);
  const btn = document.getElementById('pf-measure');
  if (btn) { btn.classList.toggle('is-busy', busy); btn.disabled = busy; }
  setText('pf-measure-label', busy ? 'Идёт замер…' : `Замер ${duration} с`);
}

export function setProgress(ratio, remaining) {
  const fill = document.getElementById('pf-progress-fill');
  if (fill) fill.style.transform = `scaleX(${ratio.toFixed(3)})`;
  setText('pf-progress-text', `Замер: ${remaining} с осталось`);
}

export function syncDuration(root, duration) {
  if (!root) return;
  root.querySelectorAll('[data-pf-dur]').forEach(b => {
    const on = Number(b.getAttribute('data-pf-dur')) === duration;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  setText('pf-measure-label', `Замер ${duration} с`);
}