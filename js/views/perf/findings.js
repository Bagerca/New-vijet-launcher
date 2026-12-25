// ФАЙЛ: js/views/perf/findings.js
/* ФАЙЛ: js/views/perf/findings.js — v2
* ПРАВИЛА ДИАГНОСТИКИ. Чистая функция, без DOM.
* НОВОЕ В v2 (фаза D1): правило разреза «служебные / виджетные» доставки.
*/
import { ANIMS_WARN, LOAD_WARN } from './constants.js';
import { n1, int } from './format.js';
export function buildFindings(data, launcherRate, rows) {
const out = [];
const m = data && data.metrics;
const bus = (data && data.bus) || { clients: 0, obs: 0 };
if (!m) {
out.push({ tone: 'warn', text: 'Сервер не отдал метрики. Возможно, запущена старая версия бэкенда — перезапустите лаунчер.' });
return out;
}
if (bus.obs === 0) {
out.push({ tone: 'info', text: 'Ни один виджет не зарегистрирован из OBS. Откройте OBS со сценами пака — иначе замер покажет только лаунчер.' });
}
const totalOut = (m.totals && m.totals.out) || 0;
const serviceOut = (m.totals && m.totals.serviceOut) || 0;
const widgetOut = (m.totals && m.totals.widgetOut) || 0;
if (totalOut > 0) {
const share = Math.round((serviceOut / totalOut) * 100);
out.push({
tone: share > 50 ? 'warn' : 'info',
text: `Служебные рассылки сервера: ${int(serviceOut)} доставок (${share}%) — roster/transport/queue/конфиг/сцена. Виджетная телеметрия и команды: ${int(widgetOut)} (${100 - share}%).`
});
}
if (m.rate.amp >= 6) {
out.push({
tone: 'bad',
text: `Усиление ×${n1(m.rate.amp)}: каждое действие виджета ретранслируется ${Math.round(m.rate.amp)} клиентам. Телеметрия уходит всем, хотя нужна только дашбордам. Адресная рассылка снимет основную часть.`
});
} else if (m.rate.amp > 0) {
out.push({ tone: 'ok', text: `Усиление ×${n1(m.rate.amp)} — ретрансляция умеренная.` });
}
const cost = Array.isArray(m.cost) ? m.cost : [];
const topCost = cost[0];
if (topCost && totalOut > 0 && topCost[2] / totalOut > 0.3) {
out.push({
tone: 'warn',
text: `«${topCost[0]}» съедает ${Math.round(topCost[2] / totalOut * 100)}% всех доставок (${int(topCost[2])} пробуждений процессов). Это самый дорогой кадр шины — с него и начинаем оптимизацию.`
});
}
const animsLeader = rows.slice().sort((a, b) => (b.anims || 0) - (a.anims || 0))[0];
if (animsLeader && (animsLeader.anims || 0) >= ANIMS_WARN) {
out.push({
tone: 'warn',
text: `«${animsLeader.id}» держит ${animsLeader.anims} активных анимаций одновременно. Каждая из них — работа композитора каждый кадр, даже когда сцена не в эфире. Проверьте декорации темы и бесконечные CSS-циклы.`
});
}
const loadLeader = rows.find(r => r.load !== null);
if (loadLeader && loadLeader.load >= LOAD_WARN) {
out.push({
tone: 'warn',
text: `«${loadLeader.id}» блокирует свой поток ${n1(loadLeader.load)}% времени (задачи длиннее 50 мс). Это уже видно как подлагивание оверлея.`
});
}
const nodesLeader = rows.slice().sort((a, b) => (b.nodes || 0) - (a.nodes || 0))[0];
if (nodesLeader && (nodesLeader.nodes || 0) > 1200) {
out.push({
tone: 'warn',
text: `«${nodesLeader.id}» раздул DOM до ${nodesLeader.nodes} элементов. Проверьте, что лента чистится, а не копится.`
});
}
if (m.cpu.pct > 12) {
out.push({ tone: 'warn', text: `Бэкенд держит ${n1(m.cpu.pct)}% ядра в простое — стоит проверить, кто шумит.` });
} else if (m.cpu.pct > 0) {
out.push({ tone: 'ok', text: `Бэкенд почти не грузит CPU (${n1(m.cpu.pct)}% ядра) — основная нагрузка в процессах OBS, а не в сервере.` });
}
if (launcherRate > 20) {
out.push({ tone: 'warn', text: `Лаунчер принимает ${n1(launcherRate)} событий/с — каждое вызывает перерисовку дашборда.` });
}
if (!rows.length) {
out.push({ tone: 'info', text: 'Зонд виджетов пока пуст. Он приезжает вместе с телеметрией: подождите до 10 секунд после открытия OBS.' });
}
if (!out.length) out.push({ tone: 'ok', text: 'Аномалий не видно. Снимите замер в обычном режиме эфира.' });
return out;
}