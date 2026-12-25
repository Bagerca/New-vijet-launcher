// ФАЙЛ: js/views/perf/probe/views.js
/* ФАЙЛ: js/views/perf/probe/views.js — v1
* СОХРАНЁННЫЕ ВИДЫ И ОТМЕНА СБРОСА. localStorage + снимок/применение вида.
*/
import { state } from './state.js';
import { VIEWS_KEY, VIEWS_MAX, UNDO_MS, FILTERS, SORTS, DEFAULTS } from './constants.js';
import { clamp } from './model.js';
import * as dom from './dom.js';
export function readViews() {
try {
const raw = localStorage.getItem(VIEWS_KEY);
const arr = raw ? JSON.parse(raw) : [];
return Array.isArray(arr) ? arr.slice(0, VIEWS_MAX) : [];
} catch (e) { return []; }
}
export function writeViews() {
try { localStorage.setItem(VIEWS_KEY, JSON.stringify(state.views.slice(0, VIEWS_MAX))); }
catch (e) { /* переполнение — не критично */ }
}
export function snapshotView() {
return {
q: state.q, filter: state.filter, sort: state.sort, dir: state.dir,
group: state.group, dense: state.dense, showSleep: state.showSleep,
staleAt: state.staleAt, animAlarm: state.animAlarm
};
}
export function applyView(v) {
Object.assign(state, {
q: String(v.q ?? ''), filter: FILTERS.some(f => f.id === v.filter) ? v.filter : 'all',
sort: SORTS.some(s => s.id === v.sort) ? v.sort : 'load',
dir: v.dir === 'asc' ? 'asc' : 'desc',
group: v.group !== false, dense: Boolean(v.dense), showSleep: v.showSleep !== false,
staleAt: clamp(Number(v.staleAt) || 15, 5, 30),
animAlarm: clamp(Number(v.animAlarm) || 60, 10, 200)
});
state.sig = {};
dom.render();
}
export function showUndo(prev) {
state.undo = prev;
dom.showUndo();
if (state.undoTimer) clearTimeout(state.undoTimer);
state.undoTimer = setTimeout(hideUndo, UNDO_MS);
}
export function hideUndo() {
state.undo = null;
if (state.undoTimer) { clearTimeout(state.undoTimer); state.undoTimer = null; }
dom.hideUndo();
}
export { DEFAULTS };