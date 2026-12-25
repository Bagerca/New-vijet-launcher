// ФАЙЛ: tools/doctor/checks/server.js
/* ФАЙЛ: tools/doctor/checks/server.js — v1
* СЕКЦИЯ 11. ЖИВОЙ ЛОКАЛЬНЫЙ СЕРВЕР.
* Проверяется не только /api/ping, но и ТО, что сервер реально отдаёт:
* каждый критический .js скачивается и парсится. Именно эти URL грузит OBS.
*
* Вынесено из tools/doctor.js v2.3 без изменения вердиктов и текстов.
*/
const { PORT } = require('../constants');
const { pingPort, getJson, getText } = require('../net');
const { syntaxErrorOf } = require('../syntax');
const report = require('../report');
async function checkServer(pack) {
report.section('11. ЛОКАЛЬНЫЙ СЕРВЕР');
const alive = await pingPort(PORT);
if (!alive) {
report.warn(`Порт ${PORT} закрыт — лаунчер не запущен. Проверки живого состояния и отдаваемых файлов пропущены.`);
return;
}
report.ok(`Порт ${PORT} отвечает`);
try {
const d = await getJson(`http://127.0.0.1:${PORT}/api/ping`);
const c = d.config || {};
const s = c.schema || {};
if (s.passthrough) report.fail(`Схема в PASSTHROUGH: ${(s.errors || []).join('; ') || 'причина не указана'}`);
else report.ok(`Схема v${s.version}: ${s.widgets} виджетов, атомарных путей ${s.atomicPaths}`);
report.info(`Конфиг: rev ${c.rev}, записей на диск ${c.writes}, «грязный» ${c.dirty ? 'да' : 'нет'}`);
report.info(`WS-клиентов: ${d.clients}`);
const roster = (d.widgets && d.widgets.widgets) || [];
const obs = roster.filter(w => w.source === 'obs').map(w => w.widget);
if (obs.length) report.ok(`В OBS на связи: ${[...new Set(obs)].join(', ')}`);
else report.warn('Ни один виджет не зарегистрирован из OBS. Открой OBS со сценами пака.');
if (d.httpCache) report.info(`HTTP-кэш: 304 = ${d.httpCache.hits304}, полных = ${d.httpCache.served}, байт = ${d.httpCache.bytes}`);
if (d.emoteHub) report.info(`Хаб смайлов: каналов ${d.emoteHub.channels.length}, запросов к провайдерам ${d.emoteHub.emoteFetches}, из кэша ${d.emoteHub.hits}`);
if (d.composite) report.info(`Режим сцен: ${d.composite.mode}${d.composite.busy ? ' (занят)' : ''}`);
if (d.pack) report.info(`Пак на сервере: ${d.pack.installedVersion ? 'v' + d.pack.installedVersion : 'встроенный'}${d.pack.activeDir ? ' (' + d.pack.activeDir + ')' : ''}`);
} catch (e) {
report.fail(`/api/ping не ответил: ${e.message}`);
}
const urls = [
'/js/utils/configOps.js',
'/js/utils/icons.js',
'/data/configContract.js',
'/widgets/shared/WidgetCore.js',
'/widgets/shared/twitchHub.js',
'/widgets/shared/sceneScreens.js',
'/widgets/shared/tmi.min.js'
];
if (pack && Array.isArray(pack.widgets)) {
for (const w of pack.widgets) {
const p = String(w.path || '').replace(/index\.html$/, 'script.js');
if (p && !urls.includes(p)) urls.push(p);
}
}
let servedBroken = 0;
let servedChecked = 0;
for (const u of urls) {
let res;
try { res = await getText(`http://127.0.0.1:${PORT}${u}`); }
catch (e) { report.fail(`Сервер не отдал ${u}: ${e.message}`); servedBroken++; continue; }
if (res.status !== 200) {
report.fail(`Сервер не отдал ${u} (HTTP ${res.status}) — страница виджета в OBS останется без скрипта`);
servedBroken++;
continue;
}
servedChecked++;
const err = syntaxErrorOf(res.body, u);
if (err) {
report.fail(`СЕРВЕР ОТДАЁТ БИТЫЙ ${u}: ${err.message}`);
servedBroken++;
}
}
if (servedBroken === 0) report.ok(`Сервер отдаёт ${servedChecked} критических .js — все парсятся. OBS получает здоровые файлы.`);
else report.info('Это прямой ответ на «виджеты не появились»: OBS грузит именно эти URL. Смотри строки [X] выше.');
try {
const r = await getText(`http://127.0.0.1:${PORT}/widgets/shared/fonts.css`);
if (r.status !== 200) report.warn(`Сервер не отдаёт /widgets/shared/fonts.css (HTTP ${r.status})`);
} catch (e) { /* порт уже проверен выше */ }
}
module.exports = { checkServer };