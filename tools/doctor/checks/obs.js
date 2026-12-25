// ФАЙЛ: tools/doctor/checks/obs.js
/* ФАЙЛ: tools/doctor/checks/obs.js — v1
* СЕКЦИЯ 12. АУДИТ OBS: «глаз выключен», дубли виджетов, выгрузка при
* скрытии (shutdown), лишние источники вне раскладки, фон выше контента.
*
* Вынесено из tools/doctor.js v2.3 без изменения вердиктов и текстов.
* Классификатор OVERLAY_IDS берётся из constants (уже без выведенных виджетов).
*
* obs-websocket-js требуется ЛЕНИВО внутри функции: без него аудит
* деградирует в ошибку с подсказкой npm install, а не роняет весь doctor.
*/
const path = require('path');
const { ROOT, PORT, OBS_URL, BACKGROUND_IDS, OVERLAY_IDS } = require('../constants');
const { readText } = require('../util');
const report = require('../report');
async function checkObs(pack) {
report.section('12. АУДИТ OBS');
let OBSWebSocket;
try { OBSWebSocket = require('obs-websocket-js').default; }
catch (e) { report.fail('obs-websocket-js не установлен — npm install'); return; }
const obs = new OBSWebSocket();
try {
await obs.connect(OBS_URL, undefined, { rpcVersion: 1 });
report.ok('Подключено к OBS WebSocket 4455');
} catch (e) {
report.warn(`OBS недоступен (${e.message}). Проверь: Инструменты → Настройки WebSocket, порт 4455, аутентификация снята.`);
return;
}
try {
const namespace = (pack && pack.namespace) || 'Виджет: ';
const layerPrefix = (pack && pack.layerPrefix) || '🧩 [Слой] ';
const externalPrefix = (pack && pack.externalPrefix) || '🔗 [Внешний] ';
const nameToId = new Map();
if (pack && Array.isArray(pack.widgets)) {
for (const w of pack.widgets) nameToId.set(String(w.name), String(w.id).toLowerCase());
}
const layoutIds = new Map();
if (pack && pack.layout) {
for (const [scene, rows] of Object.entries(pack.layout)) {
const set = new Set();
for (const r of rows || []) {
const ref = String((r && r.ref) || '');
if (ref.startsWith('widget:')) set.add(ref.slice(7).toLowerCase());
}
layoutIds.set(scene, set);
}
}
let compositeMode = 'split';
try {
const state = JSON.parse(readText(path.join(ROOT, 'data', 'composite-layout.json')));
compositeMode = state && state.mode === 'layers' ? 'layers' : 'split';
} catch (e) { /* файла нет — считаем split */ }
const { inputs } = await obs.call('GetInputList');
const browsers = (inputs || []).filter(i => (i.unversionedInputKind || i.inputKind) === 'browser_source');
const byId = new Map();
let shutdownCount = 0;
let foreignUrl = 0;
for (const b of browsers) {
let st = {};
try { st = (await obs.call('GetInputSettings', { inputName: b.inputName })).inputSettings || {}; }
catch (e) { report.warn(`Настройки не прочитаны: ${b.inputName}`); continue; }
const url = String(st.url || '');
let id = null;
try {
const u = new URL(url);
const m = u.pathname.match(/^\/(?:widgets\/)?([a-z0-9_-]+)\/index\.html$/i);
if (m && String(u.port) === String(PORT)) id = m[1].toLowerCase();
} catch (e) { /* не URL */ }
const isOursByName = String(b.inputName || '').startsWith(namespace);
if (st.shutdown === true && (id || isOursByName)) {
shutdownCount++;
report.fail(`«${b.inputName}»: включена выгрузка при скрытии (shutdown) — источник перезагружается на каждой смене сцены.`);
}
if (!id && isOursByName) {
foreignUrl++;
report.fail(`«${b.inputName}»: имя наше, а URL не распознан (${url || 'пусто'}). Лаунчер такой источник не видит и не чинит.`);
}
if (id) {
if (!byId.has(id)) byId.set(id, []);
byId.get(id).push(b.inputName);
}
}
report.ok(`Браузер-источников всего: ${browsers.length}, распознано наших: ${byId.size}`);
if (shutdownCount === 0) report.ok('Выгрузка при скрытии нигде не включена — мерцания при смене сцен быть не должно');
if (foreignUrl === 0) report.ok('Все источники с нашим именем имеют корректный URL');
for (const [id, names] of byId) {
if (names.length > 1) report.fail(`Дубль виджета «${id}»: ${names.join(', ')} — двойной звук и двойная нагрузка.`);
}
if (pack && Array.isArray(pack.widgets)) {
const missing = pack.widgets.map(w => w.id).filter(id => !byId.has(id) && id !== 'composite');
if (missing.length) report.warn(`Не найдены в OBS: ${missing.join(', ')}. Запусти «Авто-настройка OBS».`);
else report.ok('Все виджеты манифеста присутствуют в OBS');
}
const sceneList = await obs.call('GetSceneList');
const scenes = sceneList.scenes || [];
report.info(`Текущая программная сцена: «${sceneList.currentProgramSceneName || '?'}» · режим сцен: ${compositeMode}`);
const packScenes = (pack && pack.scenes) || [];
const isContentItem = (item) => {
const n = String(item.sourceName || '');
const wid = nameToId.get(n);
if (wid) return !BACKGROUND_IDS.has(wid) && !OVERLAY_IDS.has(wid);
if (n.startsWith(namespace) || n.startsWith(layerPrefix) || n.startsWith(externalPrefix) || n.startsWith('⚙️ [Ядро]')) return false;
return true;
};
let hiddenTotal = 0;
let strayTotal = 0;
let coverTotal = 0;
for (const scene of scenes) {
if (!packScenes.includes(scene.sceneName)) continue;
const raw = (await obs.call('GetSceneItemList', { sceneName: scene.sceneName })).sceneItems || [];
const items = raw.slice().sort((a, b) => a.sceneItemIndex - b.sceneItemIndex);
const ours = items.filter(i => String(i.sourceName || '').startsWith(namespace));
const expected = layoutIds.get(scene.sceneName) || new Set();
const hidden = ours.filter(i => i.sceneItemEnabled === false);
if (compositeMode !== 'layers' && hidden.length) {
hiddenTotal += hidden.length;
report.fail(`«${scene.sceneName}»: СКРЫТЫ (глаз выключен): ${hidden.map(h => h.sourceName).join(', ')}.`);
}
const stray = [];
for (const it of ours) {
const wid = nameToId.get(String(it.sourceName)) || null;
if (!wid || !expected.has(wid)) stray.push({ item: it, id: wid });
}
if (stray.length) {
const heavy = stray.filter(o => o.id && (BACKGROUND_IDS.has(o.id) || o.id === 'blur'));
const light = stray.filter(o => !(o.id && (BACKGROUND_IDS.has(o.id) || o.id === 'blur')));
if (heavy.length) {
strayTotal += heavy.length;
report.fail(`«${scene.sceneName}»: вне раскладки полноэкранный слой: ${heavy.map(o => o.item.sourceName).join(', ')} — он способен накрыть сцену целиком. Убери ЭЛЕМЕНТ с этой сцены (источник не удаляй).`);
}
if (light.length) {
strayTotal += light.length;
report.warn(`«${scene.sceneName}»: вне раскладки пака: ${light.map(o => o.item.sourceName).join(', ')}`);
}
}
for (const it of ours) {
const wid = nameToId.get(String(it.sourceName));
if (!wid || !BACKGROUND_IDS.has(wid)) continue;
const below = items.filter(x => x.sceneItemIndex < it.sceneItemIndex && isContentItem(x));
if (below.length) {
coverTotal++;
report.fail(`«${scene.sceneName}»: «${it.sourceName}» лежит ВЫШЕ контента (${below.map(b => b.sourceName).slice(0, 6).join(', ')}) — фон перекрывает виджеты. Опусти его в самый низ списка источников.`);
}
}
const foreign = items.filter(i => {
const n = String(i.sourceName || '');
return !n.startsWith(namespace) && !n.startsWith(externalPrefix) && !n.startsWith('⚙️ [Ядро]') && !n.startsWith(layerPrefix);
});
report.info(`«${scene.sceneName}»: элементов ${items.length}, наших ${ours.length}, по раскладке ${expected.size}, скрытых наших ${hidden.length}, вне раскладки ${stray.length}, сторонних ${foreign.length}`);
}
if (compositeMode === 'layers') {
report.info('Режим «Слои»: отдельные источники скрыты штатно — видимость проверяется у источников-слоёв.');
} else if (hiddenTotal === 0) {
report.ok('Все наши источники видимы на сценах пака (глаз включён)');
} else {
report.info('Скрытые источники лечатся кнопкой «Починить источник» в дашборде виджета или глазами в OBS.');
}
if (strayTotal === 0) report.ok('Раскладка сцен совпадает с паком: лишних наших источников нет');
else report.info('Лишние элементы появились от старых «Починок» или ручных правок. Новая ensure() их больше не создаёт.');
if (coverTotal === 0) report.ok('Фоны сцен лежат ниже контента — ничего не перекрыто');
const layers = (inputs || []).filter(i => String(i.inputName || '').startsWith(layerPrefix));
if (compositeMode !== 'layers' && layers.length) {
report.warn(`Режим «Раздельно», но в OBS остались слои: ${layers.map(l => l.inputName).join(', ')}. Разбери/пересобери слои на Дашборде.`);
}
} catch (e) {
report.fail(`Аудит OBS прерван: ${e.message}`);
} finally {
try { await obs.disconnect(); } catch (e) { /* ignore */ }
}
}
module.exports = { checkObs };