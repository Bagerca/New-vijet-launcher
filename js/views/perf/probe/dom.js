// ФАЙЛ: js/views/perf/probe/dom.js
/* ФАЙЛ: js/views/perf/probe/dom.js — v1
* DOM-АПДЕЙТЕРЫ ПАНЕЛИ ЗОНДА. Единственный модуль, пишущий в документ.
* Сигнатурные guard'и сохранены: повторный render не пересоздаёт контролы.
*/
import { state } from './state.js';
import { ic } from '../format.js';
import {
totals, visibleRows, scenes, activeSceneIndex, shortScene, sceneGlyph
} from './model.js';
import {
skeleton, scenesEmptyHtml, sceneButtonHtml, tableHtml, emptyHtml,
footHtml, matrixView, drawerHtml, viewsHtml, undoHtml, toastHtml
} from './template.js';
export function setText(id, value) {
const el = state.root && state.root.querySelector('#' + id);
const next = String(value);
if (el && el.textContent !== next) el.textContent = next;
}
export function setHtml(el, html, sigKey) {
if (!el) return;
if (state.sig[sigKey] === html) return;
state.sig[sigKey] = html;
el.innerHTML = html;
}
export function renderHead(t) {
const sceneName = state.scene ? shortScene(state.scene) : null;
const sub = state.rows.length === 0
? 'Откройте OBS со сценами пака — данные приходят вместе с телеметрией каждые 4–10 секунд.'
: (sceneName
? `Активная сцена: ${sceneName}${state.sceneLayers ? ' · режим слоёв' : ''} · ${t.obs} OBS / ${t.preview} превью`
: `Сцена неизвестна — сон не проверяется · ${t.obs} OBS / ${t.preview} превью`);
setText('pb-sub', sub);
setText('pb-count', `${t.total} с зондом`);
setText('pb-sleep', `${t.asleep} спят · ${t.awake} активны`);
setText('pb-support', `longtask: ${state.supported === null ? '—' : (state.supported ? 'есть' : 'нет')}`);
const el = state.root.querySelector('#pb-verdict');
if (!el) return;
let cls = 'pb-verdict', text = '—';
if (state.manifestState !== 'ready') { cls += ' is-idle'; text = 'манифест не загружен'; }
else if (!state.sceneOk || !state.scene) { cls += ' is-idle'; text = 'сцена неизвестна'; }
else if (state.sceneLayers) { cls += ' is-idle'; text = 'режим слоёв'; }
else if (t.bad > 0) { cls += ' is-bad'; text = `${t.bad} расхождени${t.bad === 1 ? 'е' : 'й'}`; }
else { cls += ' is-ok'; text = 'сон корректен'; }
if (el.className !== cls) el.className = cls;
if (el.textContent !== text) el.textContent = text;
}
export function renderScenes() {
const host = state.root.querySelector('#pb-scenes');
if (!host) return;
const list = scenes();
if (!list.length) {
const msg = state.manifestState === 'error'
? `Манифест раскладки недоступен (${state.manifestError || 'нет ответа'}). Карта сцен и проверка сна отключены.`
: 'Читаю манифест раскладки…';
setHtml(host, scenesEmptyHtml(msg), 'scenes');
return;
}
const active = activeSceneIndex();
const html = list.map((name, idx) => {
let count = 0;
state.membership.forEach(set => { if (set.has(idx)) count++; });
return sceneButtonHtml(name, idx, count, idx === active);
}).join('');
setHtml(host, html, 'scenes');
}
export function renderTable() {
const host = state.root.querySelector('#pb-tbody');
const empty = state.root.querySelector('#pb-empty');
if (!host) return;
const list = visibleRows();
const maxLoad = state.rows.reduce((m, r) => Math.max(m, r.load || 0), 1);
if (empty) {
empty.classList.toggle('is-hidden', list.length > 0);
if (!list.length) {
const msg = state.rows.length === 0
? 'Ни один виджет ещё не прислал зонд. Откройте OBS со сценами пака.'
: 'Под текущий фильтр не попал ни один виджет. Сбросьте поиск или фильтр.';
setHtml(empty, emptyHtml(msg), 'empty');
}
}
setHtml(host, tableHtml(list, maxLoad), 'table');
}
export function renderFoot(t) {
const host = state.root.querySelector('#pb-foot');
if (!host) return;
setHtml(host, footHtml(t), 'foot');
}
export function renderMatrix() {
const host = state.root.querySelector('#pb-matrix');
const note = state.root.querySelector('#pb-matrixnote');
if (!host) return;
const view = matrixView();
setHtml(host, view.html, 'matrix');
if (note && note.textContent !== view.note) note.textContent = view.note;
}
export function renderDrawer() {
const host = state.root.querySelector('#pb-drawer');
const scrim = state.root.querySelector('#pb-scrim');
if (!host) return;
const row = state.rows.find(r => r.key === state.drawerKey);
const open = Boolean(row);
host.classList.toggle('is-hidden', !open);
if (scrim) scrim.classList.toggle('is-hidden', !open);
if (!open) { state.drawerKey = null; return; }
setHtml(host, drawerHtml(row), 'drawer');
}
export function renderViews() {
const host = state.root.querySelector('#pb-views');
if (!host) return;
setHtml(host, viewsHtml(), 'views');
}
export function syncControls() {
const r = state.root;
const q = r.querySelector('#pb-q');
if (q && document.activeElement !== q && q.value !== state.q) q.value = state.q;
const sort = r.querySelector('#pb-sort');
if (sort && sort.value !== state.sort) sort.value = state.sort;
const dir = r.querySelector('#pb-dir');
if (dir) {
dir.innerHTML = state.dir === 'asc' ? ic('chevronUp') : ic('chevronDown');
dir.title = state.dir === 'asc' ? 'По возрастанию' : 'По убыванию';
}
r.querySelectorAll('[data-pb-filter]').forEach(b => {
const on = b.getAttribute('data-pb-filter') === state.filter;
b.classList.toggle('is-active', on);
b.setAttribute('aria-pressed', on ? 'true' : 'false');
});
[['#pb-group', 'group'], ['#pb-dense', 'dense'], ['#pb-showsleep', 'showSleep']].forEach(([sel, key]) => {
const el = r.querySelector(sel);
if (el && el.checked !== Boolean(state[key])) el.checked = Boolean(state[key]);
});
const stale = r.querySelector('#pb-stale');
if (stale && document.activeElement !== stale && stale.value !== String(state.staleAt)) stale.value = String(state.staleAt);
const alarm = r.querySelector('#pb-alarm');
if (alarm && document.activeElement !== alarm && alarm.value !== String(state.animAlarm)) alarm.value = String(state.animAlarm);
setText('pb-stale-val', `${state.staleAt} с`);
setText('pb-alarm-val', String(state.animAlarm));
const shell = r.querySelector('#pb-shell');
if (shell) shell.classList.toggle('is-dense', state.dense);
}
export function render() {
if (!state.root || !state.root.isConnected) return;
const t = totals();
renderHead(t);
renderScenes();
syncControls();
renderViews();
renderTable();
renderFoot(t);
renderMatrix();
renderDrawer();
}
export function toast(text, tone = 'info') {
const el = state.root && state.root.querySelector('#pb-toast');
if (!el) return;
el.className = `pb-toast is-${tone}`;
el.innerHTML = toastHtml(text, tone);
if (state.toastTimer) clearTimeout(state.toastTimer);
state.toastTimer = setTimeout(() => {
const e2 = state.root && state.root.querySelector('#pb-toast');
if (e2) e2.classList.add('is-hidden');
state.toastTimer = null;
}, 2600);
}
export function showUndo() {
const el = state.root && state.root.querySelector('#pb-undo');
if (!el) return;
el.classList.remove('is-hidden');
el.innerHTML = undoHtml();
}
export function hideUndo() {
const el = state.root && state.root.querySelector('#pb-undo');
if (el) el.classList.add('is-hidden');
}
export function bind(root, handlers) {
root.innerHTML = skeleton();
root.addEventListener('click', handlers.onClick);
root.addEventListener('input', handlers.onInput);
root.addEventListener('change', handlers.onChange);
root.addEventListener('keydown', handlers.onKey);
}