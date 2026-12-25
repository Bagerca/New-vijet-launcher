// ФАЙЛ: js/views/perf/probe/model.js
/* ФАЙЛ: js/views/perf/probe/model.js — v1
* ЧИСТАЯ МОДЕЛЬ ЗОНДА: принадлежность сценам, ожидание сна, расхождения,
* выборка и агрегаты. Читает синглтон состояния, но не пишет в DOM.
*
* Форматтеры ic/esc/n1/int переиспользуются из perf/format.js.
* dashInt сохраняет семантику старого probePanel.dash: locale-число или «—».
*/
import { state } from './state.js';
import { int } from '../format.js';
export const dashInt = (v) => (v === null || v === undefined ? '—' : int(v));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function fmtAgo(ms) {
const s = Math.max(0, Math.round(ms / 1000));
if (s < 60) return `${s} с`;
return `${Math.floor(s / 60)} м ${s % 60} с`;
}
export function shortScene(name) {
const m = String(name || '').match(/\[Сцена\]\s*(.+)$/);
return (m ? m[1] : String(name || 'Сцена')).trim();
}
export function sceneGlyph(name) {
const s = String(name || '').trim();
const first = Array.from(s)[0] || '•';
return /[\p{Extended_Pictographic}]/u.test(first) ? first : '•';
}
export function buildMembership(manifest) {
const map = new Map();
if (!manifest || typeof manifest !== 'object') return map;
const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
const widgets = Array.isArray(manifest.widgets) ? manifest.widgets : [];
const layout = manifest.layout && typeof manifest.layout === 'object' ? manifest.layout : {};
widgets.forEach(w => { if (w && w.id) map.set(String(w.id).toLowerCase(), new Set()); });
scenes.forEach((scene, idx) => {
const rows = Array.isArray(layout[scene]) ? layout[scene] : [];
rows.forEach(r => {
const ref = String((r && r.ref) || '');
if (!ref.startsWith('widget:')) return;
const id = ref.slice(7).toLowerCase();
if (!map.has(id)) map.set(id, new Set());
map.get(id).add(idx);
});
});
return map;
}
export function scenes() {
return state.manifest && Array.isArray(state.manifest.scenes) ? state.manifest.scenes : [];
}
export function activeSceneIndex() {
const list = scenes();
if (!state.scene) return -1;
return list.indexOf(state.scene);
}
/** Ожидание по манифесту: true — виджет на активной сцене, false — вне, null — неизвестно. */
export function expectedAwake(id) {
if (state.manifestState !== 'ready' || state.sceneLayers || !state.sceneOk) return null;
const idx = activeSceneIndex();
if (idx < 0) return null;
const set = state.membership.get(String(id || '').toLowerCase());
if (!set) return null;
return set.has(idx);
}
export function mismatchOf(row) {
const exp = expectedAwake(row.id);
if (exp === null) return false;
return exp === row.asleep;
}
export function visibleRows() {
let list = state.rows.slice();
const q = state.q.trim().toLowerCase();
if (q) list = list.filter(r => r.id.includes(q) || r.source.includes(q));
if (!state.showSleep) list = list.filter(r => !r.asleep);
if (state.filter === 'awake') list = list.filter(r => !r.asleep);
else if (state.filter === 'asleep') list = list.filter(r => r.asleep);
else if (state.filter === 'bad') list = list.filter(mismatchOf);
const dir = state.dir === 'asc' ? 1 : -1;
const val = (r) => {
switch (state.sort) {
case 'anims': return r.anims === null ? -1 : r.anims;
case 'nodes': return r.nodes === null ? -1 : r.nodes;
case 'heap': return r.heapMb === null ? -1 : r.heapMb;
case 'age': return r.age || 0;
case 'status': return (mismatchOf(r) ? 2 : (r.asleep ? 0 : 1));
case 'id': return r.id;
default: return r.load === null ? -1 : r.load;
}
};
list.sort((a, b) => {
const va = val(a), vb = val(b);
if (typeof va === 'string') return va.localeCompare(vb, 'ru') * dir;
if (va !== vb) return (va - vb) * dir;
return a.id.localeCompare(b.id, 'ru');
});
return list;
}
export function totals() {
const t = {
total: state.rows.length, awake: 0, asleep: 0, bad: 0, stale: 0,
anims: 0, animsTotal: 0, nodes: 0, heapMb: 0, loadMax: 0, loadKnown: false,
alarm: 0, obs: 0, preview: 0
};
for (const r of state.rows) {
if (r.asleep) t.asleep++; else t.awake++;
if (mismatchOf(r)) t.bad++;
if (r.age > state.staleAt * 1000) t.stale++;
if (r.source === 'obs') t.obs++; else t.preview++;
t.anims += r.anims || 0;
t.animsTotal += r.animsTotal || 0;
t.nodes += r.nodes || 0;
t.heapMb += r.heapMb || 0;
if ((r.anims || 0) >= state.animAlarm) t.alarm++;
if (r.load !== null) { t.loadKnown = true; t.loadMax = Math.max(t.loadMax, r.load); }
}
t.heapMb = Math.round(t.heapMb * 10) / 10;
return t;
}