// ФАЙЛ: tools/doctor/checks/manifests.js
/* ФАЙЛ: tools/doctor/checks/manifests.js — v1
* СЕКЦИИ 7–10. Контракт и манифест виджетов, манифест раскладки OBS,
* расхождение реестров, полнота config.json.
*
* Вынесено из tools/doctor.js v2.3 без изменения вердиктов и текстов.
* Поток данных сохранён: checkManifests() возвращает { manifestIds, packIds, pack },
* которые входная точка передаёт в checkConfig / checkServer / checkObs.
*/
const fs = require('fs');
const path = require('path');
const { ROOT, REGISTRY_EXPECTED } = require('../constants');
const { readText } = require('../util');
const { loadPureDataModule } = require('../dataModules');
const report = require('../report');
/* ------------------------------------------------- 7. маркеры ESM для Electron */
function checkModuleMarkers() {
const markers = [
{ dir: 'data', why: 'configContract.js и widgetsManifest.js', critical: true },
{ dir: 'widgets', why: 'media-db.js и модули виджетов', critical: true },
{ dir: 'js', why: 'configOps.js и клиентские модули в тестах', critical: false }
];
for (const m of markers) {
const file = path.join(ROOT, m.dir, 'package.json');
const bad = (msg) => { if (m.critical) report.fail(msg); else report.warn(msg); };
if (!fs.existsSync(file)) {
bad(`${m.dir}/package.json отсутствует — ${m.why} будут прочитаны как CommonJS.`);
continue;
}
try {
const json = JSON.parse(readText(file));
if (json && json.type === 'module') report.ok(`${m.dir}/package.json: type=module — ESM читается и Node, и Electron`);
else bad(`${m.dir}/package.json без "type":"module" — ${m.why} не загрузятся как ESM.`);
} catch (e) {
bad(`${m.dir}/package.json повреждён: ${e.message}`);
}
}
}
/* ------------------------------------------- 7-9. контракт, раскладка, реестры */
async function checkManifests() {
report.section('7. КОНТРАКТ И МАНИФЕСТ ВИДЖЕТОВ');
checkModuleMarkers();
try {
const mod = await loadPureDataModule(path.join(ROOT, 'data', 'configContract.js'));
const contract = mod.namespace;
report.ok(`configContract.js: версия схемы ${contract.CONFIG_VERSION}, протокол ${contract.PROTOCOL_VERSION}`);
const structured = Object.keys(contract.STRUCTURED || {});
report.info(`Атомарные пути: ${structured.length ? structured.join(', ') : 'нет'}`);
} catch (e) {
report.fail(`configContract.js не загрузился: ${e.message}`);
}
let manifestIds = [];
try {
const mod = await loadPureDataModule(path.join(ROOT, 'data', 'widgetsManifest.js'));
const list = Array.isArray(mod.namespace.widgetsManifest) ? mod.namespace.widgetsManifest : [];
if (!list.length) throw new Error('манифест пуст');
manifestIds = list.map(w => String(w.id).toLowerCase());
report.ok(`widgetsManifest.js: ${list.length} виджетов`);
const noControls = list.filter(w => !Array.isArray(w.controls) || w.controls.length === 0);
if (noControls.length) report.warn(`Без контролов: ${noControls.map(w => w.id).join(', ')}`);
} catch (e) {
report.fail(`widgetsManifest.js не загрузился: ${e.message}`);
report.info('Бэкенд уйдёт в PASSTHROUGH: конфиг не нормализуется, дефолты не подставляются.');
return { manifestIds, packIds: [], pack: null };
}
report.section('8. МАНИФЕСТ РАСКЛАДКИ OBS');
let pack = null;
let packIds = [];
const packPath = path.join(ROOT, 'data', 'pack-manifest.json');
try {
pack = JSON.parse(readText(packPath));
packIds = (pack.widgets || []).map(w => String(w.id).toLowerCase());
report.ok(`pack-manifest.json v${pack.version}: ${packIds.length} виджетов, ${(pack.scenes || []).length} сцен`);
const known = new Set(packIds);
let badRefs = 0;
for (const [scene, rows] of Object.entries(pack.layout || {})) {
if (!(pack.scenes || []).includes(scene)) {
report.warn(`Раскладка есть, а сцены нет в списке scenes: «${scene}»`);
}
for (const row of rows || []) {
const ref = String(row.ref || '');
if (ref.startsWith('widget:') && !known.has(ref.slice(7).toLowerCase())) {
report.fail(`«${scene}»: ссылка на неизвестный виджет ${ref}`);
badRefs++;
}
if (!/^(widget|audio|device):/.test(ref)) {
report.fail(`«${scene}»: некорректная ссылка раскладки ${ref}`);
badRefs++;
}
}
}
if (badRefs === 0) report.ok('Все ссылки раскладки резолвятся');
const noLayout = packIds.filter(id => {
return !Object.values(pack.layout || {}).some(rows => (rows || []).some(r => r.ref === 'widget:' + id));
});
if (noLayout.length) report.warn(`Виджеты без размещения ни на одной сцене: ${noLayout.join(', ')}`);
} catch (e) {
report.fail(`pack-manifest.json: ${e.message}`);
report.info('Авто-настройка OBS будет заблокирована (это безопасно, но сцены не создать).');
}
report.section('9. РАСХОЖДЕНИЕ РЕЕСТРОВ');
if (manifestIds.length && packIds.length) {
const onlyManifest = manifestIds.filter(id => !packIds.includes(id) && !REGISTRY_EXPECTED.has(id));
const onlyPack = packIds.filter(id => !manifestIds.includes(id) && !REGISTRY_EXPECTED.has(id));
if (onlyManifest.length) report.warn(`Есть в манифесте, нет в раскладке: ${onlyManifest.join(', ')}`);
if (onlyPack.length) report.warn(`Есть в раскладке, нет в манифесте: ${onlyPack.join(', ')}`);
if (!onlyManifest.length && !onlyPack.length) report.ok('Манифест виджетов и раскладка согласованы (pet/bg — ожидаемые исключения)');
}
try {
const code = readText(path.join(ROOT, 'js', 'dashboardRegistry.js'));
const ids = [...code.matchAll(/^\s*([a-z0-9_]+):\s*[a-zA-Z0-9_]+Dash\s*,?\s*$/gm)].map(m => m[1]);
const v2mod = await loadPureDataModule(path.join(ROOT, 'data', 'v2Registry.js'));
const v2ids = Array.isArray(v2mod.namespace.V2_IDS) ? v2mod.namespace.V2_IDS : [];
if (!v2ids.length) throw new Error('V2_IDS пуст');
const missingInRegistry = v2ids.filter(id => !ids.includes(id));
const missingInV2 = ids.filter(id => !v2ids.includes(id));
if (missingInRegistry.length) report.fail(`v2Registry обещает, а dashboardRegistry не грузит: ${missingInRegistry.join(', ')}`);
if (missingInV2.length) report.warn(`Загружен, но не в навигации: ${missingInV2.join(', ')}`);
if (!missingInRegistry.length && !missingInV2.length) report.ok(`Дашборды согласованы: ${ids.length} шт. (v2Registry ↔ dashboardRegistry)`);
} catch (e) {
report.warn(`Реестры дашбордов не прочитаны: ${e.message}`);
}
return { manifestIds, packIds, pack };
}
/* ------------------------------------------------------------- 10. конфиг */
function checkConfig(manifestIds) {
report.section('10. ПОЛНОТА CONFIG.JSON');
const file = path.join(ROOT, 'config.json');
if (!fs.existsSync(file)) {
report.warn('config.json не найден — будет создан из дефолтов при первом старте');
return;
}
let cfg;
try { cfg = JSON.parse(readText(file)); }
catch (e) { report.fail(`config.json повреждён: ${e.message}. При старте будет восстановлен из бэкапа.`); return; }
const widgets = (cfg && typeof cfg.widgets === 'object' && cfg.widgets) ? cfg.widgets : {};
const keys = Object.keys(widgets);
report.ok(`Ревизия ${Number(cfg.rev) || 0}, виджетов в конфиге: ${keys.length}, канал: ${cfg.twitchChannel || 'не задан'}`);
if (!manifestIds.length) return;
const missing = manifestIds.filter(id => !keys.includes(id));
if (missing.length) {
report.fail(`Отсутствуют ключи виджетов: ${missing.join(', ')}`);
report.info('Лечится автоматически при старте — сервер нормализует конфиг по манифесту.');
} else {
report.ok('Все виджеты из манифеста присутствуют в конфиге');
}
const empty = keys.filter(id => widgets[id] && typeof widgets[id] === 'object' && Object.keys(widgets[id]).length === 0);
if (empty.length) report.warn(`Пустые объекты виджетов (дефолты не применены): ${empty.join(', ')}`);
}
module.exports = { checkManifests, checkConfig };