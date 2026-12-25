// ФАЙЛ: js/views/perf/probe/export.js
/* ФАЙЛ: js/views/perf/probe/export.js — v1
* СЕРИАЛИЗАЦИЯ ЗОНДА: текстовый отчёт, JSON-снимок, скачивание файла.
*/
import { state } from './state.js';
import { n1 } from '../format.js';
import { totals, scenes, expectedAwake, mismatchOf } from './model.js';
import { snapshotView } from './views.js';
import { toast } from './dom.js';
export function reportText() {
const t = totals();
const lines = [
'STREAM PACK — ЗОНД ВИДЖЕТОВ',
`Дата: ${new Date().toLocaleString('ru-RU')}`,
`Активная сцена: ${state.scene || 'неизвестна'}${state.sceneLayers ? ' (слои)' : ''}`,
`Вердикт сна: ${state.manifestState !== 'ready' ? 'манифест недоступен' : (!state.sceneOk ? 'сцена неизвестна' : (t.bad ? t.bad + ' расхождений' : 'корректен'))}`,
`Виджетов: ${t.total} · активны ${t.awake} · спят ${t.asleep} · устаревших ${t.stale}`,
`Анимаций крутится: ${t.anims} (объявлено ${t.animsTotal})`,
`DOM всего: ${t.nodes} · Heap всего: ${n1(t.heapMb)} МБ`,
`Макс. нагрузка main-thread: ${t.loadKnown ? n1(t.loadMax) + '%' : '—'}`,
'',
'ВИДЖЕТ            СТАТУС        АНИМ      DOM     HEAP    СЦЕНЫ'
];
const list = scenes();
for (const r of state.rows) {
const set = state.membership.get(r.id) || new Set();
const marks = list.length ? list.map((n, i) => set.has(i) ? '■' : '□').join('') : '—';
const st = mismatchOf(r) ? 'РАСХОЖДЕНИЕ' : (r.asleep ? 'СПИТ' : 'АКТИВЕН');
lines.push(
r.id.padEnd(18) + st.padEnd(14) +
String(`${r.anims ?? '—'}/${r.animsTotal ?? '—'}`).padEnd(10) +
String(r.nodes ?? '—').padEnd(8) +
String(r.heapMb === null ? '—' : n1(r.heapMb)).padEnd(8) + marks
);
}
return lines.join('\n');
}
export function download(name, text, mime) {
try {
const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url; a.download = name;
document.body.appendChild(a); a.click(); a.remove();
setTimeout(() => URL.revokeObjectURL(url), 1500);
return true;
} catch (e) { return false; }
}
export function exportAll() {
const payload = {
ts: Date.now(),
scene: { name: state.scene, ok: state.sceneOk, layers: state.sceneLayers, widgets: state.sceneWidgets },
totals: totals(),
view: snapshotView(),
probes: state.rows.map(r => ({
id: r.id, source: r.source, asleep: r.asleep,
load: r.load, tasks: r.tasks, maxTask: r.maxTask,
anims: r.anims, animsTotal: r.animsTotal, nodes: r.nodes,
heapMb: r.heapMb, hidden: r.hidden, ageMs: r.age,
expectedAwake: expectedAwake(r.id), mismatch: mismatchOf(r),
scenes: [...(state.membership.get(r.id) || [])].map(i => scenes()[i]).filter(Boolean)
}))
};
const ok = download(`probe-${Date.now()}.json`, JSON.stringify(payload, null, 2));
toast(ok ? 'Снимок сохранён в JSON.' : 'Браузер не отдал файл.', ok ? 'ok' : 'bad');
}