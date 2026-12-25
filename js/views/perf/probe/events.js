// ФАЙЛ: js/views/perf/probe/events.js
/* ФАЙЛ: js/views/perf/probe/events.js — v1
* РОУТИНГ СОБЫТИЙ ПАНЕЛИ ЗОНДА: клики, input, change, клавиатура.
*/
import { state } from './state.js';
import { VIEWS_MAX, FILTERS, SORTS, DEFAULTS } from './constants.js';
import { clamp } from './model.js';
import * as dom from './dom.js';
import * as views from './views.js';
import { reportText, exportAll, download } from './export.js';
import { copyText } from '../../../utils/clipboard.js';
export function onClick(e) {
const t = e.target;
if (!t || !t.closest) return;
const sceneBtn = t.closest('[data-pb-scene]');
if (sceneBtn) {
e.preventDefault();
state.matrixScene = Number(sceneBtn.getAttribute('data-pb-scene'));
state.sig.matrix = null;
dom.renderMatrix();
return;
}
const filterBtn = t.closest('[data-pb-filter]');
if (filterBtn) {
e.preventDefault();
state.filter = filterBtn.getAttribute('data-pb-filter');
dom.render();
return;
}
const viewBtn = t.closest('[data-pb-view]');
if (viewBtn) {
e.preventDefault();
const v = state.views[Number(viewBtn.getAttribute('data-pb-view'))];
if (v) { views.applyView(v); dom.toast(`Вид «${v.name}» применён.`); }
return;
}
const viewDel = t.closest('[data-pb-view-del]');
if (viewDel) {
e.preventDefault();
const i = Number(viewDel.getAttribute('data-pb-view-del'));
const gone = state.views.splice(i, 1)[0];
views.writeViews(); state.sig.views = null; dom.renderViews();
if (gone) dom.toast(`Вид «${gone.name}» удалён.`);
return;
}
const row = t.closest('[data-pb-row]');
if (row) {
e.preventDefault();
state.drawerKey = row.getAttribute('data-pb-row');
state.drawerJson = false;
state.sig.drawer = null;
dom.renderDrawer();
return;
}
const act = t.closest('[data-pb-act]');
if (!act) return;
const name = act.getAttribute('data-pb-act');
e.preventDefault();
if (name === 'clear-q') { state.q = ''; dom.render(); return; }
if (name === 'dir') { state.dir = state.dir === 'asc' ? 'desc' : 'asc'; dom.render(); return; }
if (name === 'reset') { const prev = views.snapshotView(); views.applyView(DEFAULTS); views.showUndo(prev); return; }
if (name === 'undo') { const prev = state.undo; views.hideUndo(); if (prev) { views.applyView(prev); dom.toast('Вид восстановлен.'); } return; }
if (name === 'save') {
if (state.views.length >= VIEWS_MAX) { dom.toast(`Максимум ${VIEWS_MAX} вида. Удалите один.`, 'bad'); return; }
const label = `${FILTERS.find(f => f.id === state.filter).label} · ${SORTS.find(s => s.id === state.sort).label}`;
state.views.push({ name: label, ...views.snapshotView() });
views.writeViews(); state.sig.views = null; dom.renderViews();
dom.toast('Вид сохранён.');
return;
}
if (name === 'copy') {
copyText(reportText()).then(ok => dom.toast(ok ? 'Отчёт скопирован.' : 'Не удалось скопировать.', ok ? 'ok' : 'bad'));
return;
}
if (name === 'export') { exportAll(); return; }
if (name === 'close-drawer') { state.drawerKey = null; state.sig.drawer = null; dom.renderDrawer(); return; }
if (name === 'toggle-json') { state.drawerJson = !state.drawerJson; state.sig.drawer = null; dom.renderDrawer(); return; }
if (name === 'copy-row') {
const r = state.rows.find(x => x.key === state.drawerKey);
if (r) copyText(JSON.stringify(r, null, 2)).then(ok => dom.toast(ok ? 'Кадр скопирован.' : 'Не удалось скопировать.', ok ? 'ok' : 'bad'));
return;
}
if (name === 'export-row') {
const r = state.rows.find(x => x.key === state.drawerKey);
if (r) {
const ok = download(`probe-${r.id}.json`, JSON.stringify(r, null, 2));
dom.toast(ok ? 'Кадр сохранён.' : 'Браузер не отдал файл.', ok ? 'ok' : 'bad');
}
return;
}
}
export function onInput(e) {
const t = e.target;
if (!t || !t.id) return;
if (t.id === 'pb-q') { state.q = t.value; dom.render(); return; }
if (t.id === 'pb-stale') { state.staleAt = clamp(Number(t.value) || 15, 5, 30); dom.render(); return; }
if (t.id === 'pb-alarm') { state.animAlarm = clamp(Number(t.value) || 60, 10, 200); dom.render(); return; }
}
export function onChange(e) {
const t = e.target;
if (!t || !t.id) return;
if (t.id === 'pb-sort') { state.sort = t.value; dom.render(); return; }
if (t.id === 'pb-group') { state.group = t.checked; state.sig.table = null; dom.render(); return; }
if (t.id === 'pb-dense') { state.dense = t.checked; state.sig.table = null; dom.render(); return; }
if (t.id === 'pb-showsleep') { state.showSleep = t.checked; dom.render(); return; }
}
export function onKey(e) {
const t = e.target;
if (e.key === 'Escape' && state.drawerKey) {
e.preventDefault();
state.drawerKey = null; state.sig.drawer = null; dom.renderDrawer();
return;
}
if ((e.key === 'Enter' || e.key === ' ') && t && t.closest) {
const row = t.closest('[data-pb-row]');
if (row) {
e.preventDefault();
state.drawerKey = row.getAttribute('data-pb-row');
state.drawerJson = false;
state.sig.drawer = null;
dom.renderDrawer();
}
}
}