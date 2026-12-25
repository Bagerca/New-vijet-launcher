// ФАЙЛ: js/views/perf/reports.js
/* ФАЙЛ: js/views/perf/reports.js — v2.1 (строка «FPS частиц» удалена: виджет выведен из пака)
* СЛОТЫ A/B И СЕРИАЛИЗАЦИЯ ОТЧЁТА.
* СОХРАНЕНО ИЗ v2: строка разреза служебных доставок. Старые сохранённые
* отчёты с полем particlesFps читаются без ошибок — поле просто игнорируется.
*/
import { REPORTS_KEY } from './constants.js';
import { fmtTime, n1, kb, dash } from './format.js';
export function readReports() {
try {
const raw = localStorage.getItem(REPORTS_KEY);
if (!raw) return { A: null, B: null };
const p = JSON.parse(raw);
return { A: p && p.A ? p.A : null, B: p && p.B ? p.B : null };
} catch (e) {
console.warn('[Perf] Отчёты не читаются, начинаю с пустых слотов:', e && e.message);
return { A: null, B: null };
}
}
export function writeReports(reports) {
try { localStorage.setItem(REPORTS_KEY, JSON.stringify(reports)); }
catch (e) { console.warn('[Perf] Отчёты не сохранились:', e && e.message); }
}
export function reportText(r) {
if (!r) return '';
const totalOut = Number(r.outTotal) || 0;
const serviceOut = Number(r.serviceOut) || 0;
const serviceShare = totalOut > 0 ? Math.round((serviceOut / totalOut) * 100) : 0;
const lines = [
'STREAM PACK — ЗАМЕР ПРОИЗВОДИТЕЛЬНОСТИ (v2)',
`Дата: ${fmtTime(r.ts)}`,
`Длительность: ${r.durationSec} с`,
`Клиентов шины: ${r.clients} (OBS: ${r.obs}, превью: ${r.preview})`,
'— ШИНА —',
`Входящих кадров: ${r.inTotal} (${n1(r.inRate)}/с, пик ${r.peakIn}/с)`,
`Входящих действий: ${r.actTotal} (${n1(r.actRate)}/с)`,
`Исходящих доставок: ${r.outTotal} (${n1(r.outRate)}/с, пик ${r.peakOut}/с)`,
`Служебные доставки: ${serviceOut} (${serviceShare}%) · виджетные: ${Number(r.widgetOut) || 0}`,
`Усиление шины: ×${n1(r.amp)}`,
`Трафик: вход ${kb(r.bytesIn)} / выход ${kb(r.bytesOut)}`,
'— БЭКЕНД —',
`CPU: ${n1(r.cpuAvg)}% ядра (пик ${n1(r.cpuPeak)}%), ядер ${r.cores}`,
`Память RSS: ${n1(r.rssMb)} МБ`,
'— ЛАУНЧЕР —',
`Принято событий: ${r.launcherEvents} (${n1(r.launcherRate)}/с)`,
'— ЗОНД ВИДЖЕТОВ (пик за окно) —',
`Виджетов с зондом: ${r.probes.length}`,
`Анимаций максимум: ${dash(r.animsMax)} (лидер: ${r.animsLeader || '—'})`,
`Нагрузка main-thread максимум: ${r.loadMax === null ? '—' : n1(r.loadMax) + '%'} (лидер: ${r.loadLeader || '—'})`,
`DOM-узлов максимум: ${dash(r.nodesMax)}`,
...r.probes.map(p => `${p.id}:${p.source} → load ${p.load === null ? '—' : n1(p.load) + '%'}, anims ${dash(p.anims)}, nodes ${dash(p.nodes)}, heap ${p.heapMb === null ? '—' : n1(p.heapMb) + ' МБ'}`),
'— ТОП ДЕЙСТВИЙ (дельта окна) —',
...(r.topActions.length ? r.topActions.map(([a, c]) => `${a}: ${c}`) : ['нет данных']),
'— СТОИМОСТЬ ДОСТАВОК (дельта окна) —',
...(r.topCost.length ? r.topCost.map(([a, i, o, ratio]) => `${a}: вход ${i} → доставок ${o}${ratio === null ? '' : ` (×${n1(ratio)})`}`) : ['нет данных']),
'— ШУМНЫЕ ВИДЖЕТЫ (дельта окна) —',
...(r.noisy.length ? r.noisy.map(([id, i, a]) => `${id}: ${i} кадров / ${a} действий`) : ['нет данных'])
];
return lines.join('\n');
}