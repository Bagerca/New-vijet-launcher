// ФАЙЛ: backend/obs/layout.js
/* ФАЙЛ: backend/obs/layout.js — v7 (секция retired: вывод виджетов из эксплуатации)
* АДАПТЕР МАНИФЕСТА РАСКЛАДКИ. Единственный источник правды — data/pack-manifest.json.
*
* НОВОЕ В v7:
*  • Секция retired: список выведенных из пака виджетов { id, name }.
*    Экспортируется как RETIRED; setupScenes удаляет эти источники из OBS
*    через RemoveInput (идемпотентно). Две защиты при нормализации:
*      – имя вне нашего namespace «Виджет: » → запись отклонена;
*      – имя совпадает с АКТИВНЫМ виджетом пака → запись отклонена
*        (иначе авто-настройка удали бы живой источник и пересоздала его).
*
* СОХРАНЕНО ИЗ v6:
*  • Секция devices: спецификация железа стримера (имена, kinds, фильтры микро,
*    громкости, разрешение вебки, метод захвата экрана) + viewport рамки.
*    Читается модулем backend/obs/hardware.js. Секция ОПЦИОНАЛЬНА: старый манифест
*    без devices продолжает работать (DEVICES === null, провижининг отключён).
*  • device-строки раскладки — золотой эталон живой раскладки стримера;
*    для вебки при НЕбазовом разрешении трансформ пересчитывает hardware.js.
*
* ГЛАВНЫЙ ИНВАРИАНТ сохранён: если манифест не загрузился — пустые структуры
* и isReady() === false. Авто-настройка и «починка» отказываются работать.
*
* Совместимость: PACK_SCENES, BROWSER_CSS, WIDGETS, INPUT_KINDS, *_AUDIO_SCENE
* сохранены — их читают composite.js, exportLayout.js, setupScenes.js, sceneManager.js.
*/
const fs = require('fs');
const path = require('path');
const MANIFEST_PATH = path.join(__dirname, '..', '..', 'data', 'pack-manifest.json');
let M = null;
let LOAD_ERROR = null;
function num(value, fallback) {
const n = Number(value);
return Number.isFinite(n) ? n : fallback;
}
function isObj(value) {
return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
/** [w, h] → { width, height } | null. Только положительные целые. */
function resPair(raw) {
if (!Array.isArray(raw) || raw.length < 2) return null;
const w = Math.round(num(raw[0], 0));
const h = Math.round(num(raw[1], 0));
if (w <= 0 || h <= 0) return null;
return { width: w, height: h };
}
function validate(raw) {
if (!raw || typeof raw !== 'object') throw new Error('корень манифеста не объект');
if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) throw new Error('scenes пуст');
if (!Array.isArray(raw.widgets) || raw.widgets.length === 0) throw new Error('widgets пуст');
if (!raw.layout || typeof raw.layout !== 'object') throw new Error('layout отсутствует');
if (!raw.audioScenes || !raw.audioScenes.system || !raw.audioScenes.mic) throw new Error('audioScenes не заданы');
for (const w of raw.widgets) {
if (!w || !w.id || !w.name || !w.path) throw new Error('некорректная запись виджета: ' + JSON.stringify(w));
}
return raw;
}
/** Нормализация одной записи devices. Невалидная запись → null (мягкая деградация). */
function normalizeDevice(raw, key) {
if (!isObj(raw) || !raw.name || !raw.kind) return null;
const filters = Array.isArray(raw.filters)
? raw.filters
.filter(f => isObj(f) && f.name && f.kind)
.map(f => ({
name: String(f.name),
kind: String(f.kind),
enabled: f.enabled !== false,
settings: isObj(f.settings) ? f.settings : {}
}))
: [];
const out = {
key,
name: String(raw.name),
kind: String(raw.kind),
settings: isObj(raw.settings) ? raw.settings : {},
fallbackSettings: isObj(raw.fallbackSettings) ? raw.fallbackSettings : null,
volumeDb: Number.isFinite(Number(raw.volumeDb)) ? Number(raw.volumeDb) : null,
mute: raw.mute === true,
mirror: raw.mirror === true,
filters
};
if (key === 'webcam') {
const r = isObj(raw.resolution) ? raw.resolution : {};
const baseline = resPair(r.baseline) || { width: 1280, height: 720 };
const preferred = Array.isArray(r.preferred) ? r.preferred.map(resPair).filter(Boolean) : [];
out.resolution = {
baseline,
preferred: preferred.length ? preferred : [baseline],
pin: r.pin !== false
};
out.fit = { bleed: Math.max(0, num(isObj(raw.fit) ? raw.fit.bleed : 2, 2)) };
}
return out;
}
/** Секция devices целиком. Нет секции → null (режим совместимости со старым паком). */
function normalizeDevices(raw) {
if (!isObj(raw)) return null;
const out = {
mic: normalizeDevice(raw.mic, 'mic'),
desktop: normalizeDevice(raw.desktop, 'desktop'),
webcam: normalizeDevice(raw.webcam, 'webcam'),
screen: normalizeDevice(raw.screen, 'screen'),
frameViewport: null
};
const vp = raw.frameViewport;
if (isObj(vp)) {
const w = num(vp.w, 0);
const h = num(vp.h, 0);
if (w > 0 && h > 0) {
out.frameViewport = {
x: num(vp.x, 0),
y: num(vp.y, 0),
w,
h,
border: Math.max(0, num(vp.border, 0)),
radius: Math.max(0, num(vp.radius, 0))
};
} else {
console.warn('[Layout] devices.frameViewport невалиден (w/h) — геометрия вебки по золотым строкам');
}
}
for (const key of ['mic', 'desktop', 'webcam', 'screen']) {
if (raw[key] && !out[key]) console.warn(`[Layout] devices.${key} невалиден — устройство пропущено`);
}
return out;
}
try {
const text = fs.readFileSync(MANIFEST_PATH, 'utf-8').replace(/^\uFEFF/, '');
M = validate(JSON.parse(text));
console.log(`[Layout] Манифест v${M.version}: ${M.widgets.length} виджетов, ${M.scenes.length} сцен`);
} catch (e) {
LOAD_ERROR = e.message;
M = null;
console.error('[Layout] МАНИФЕСТ НЕ ЗАГРУЖЕН:', e.message);
console.error('[Layout] Авто-настройка OBS заблокирована до исправления data/pack-manifest.json');
}
/* ---------------------------------------------------------- производные */
const COLLECTION_NAME = M ? String(M.collection || 'New Stream Pack') : 'New Stream Pack';
const PACK_SCENES = M ? M.scenes.slice() : [];
const SYS_AUDIO_SCENE = M ? M.audioScenes.system : '';
const MIC_AUDIO_SCENE = M ? M.audioScenes.mic : '';
const LEGACY_AUDIO_SCENE = M ? String(M.legacyAudioScene || '') : '';
const BROWSER_CSS = M ? String(M.browserCss || '') : '';
const NAMESPACE = M ? String(M.namespace || 'Виджет: ') : 'Виджет: ';
const LAYER_PREFIX = M ? String(M.layerPrefix || '🧩 [Слой] ') : '🧩 [Слой] ';
const EXTERNAL_PREFIX = M ? String(M.externalPrefix || '🔗 [Внешний] ') : '🔗 [Внешний] ';
const INPUT_KINDS = M ? M.inputKinds : { mic: [], desktop: [], webcam: [], screen: [], audioAny: [], videoAny: [] };
const DEVICES = M ? normalizeDevices(M.devices) : null;
const FRAME_VIEWPORT = DEVICES ? DEVICES.frameViewport : null;
if (M && !DEVICES) {
console.log('[Layout] Секция devices отсутствует — провижининг оборудования отключён (режим совместимости)');
}
if (DEVICES) {
const present = ['mic', 'desktop', 'webcam', 'screen'].filter(k => DEVICES[k]);
console.log(`[Layout] Devices: ${present.join(', ')}; viewport рамки ${FRAME_VIEWPORT ? `${FRAME_VIEWPORT.w}×${FRAME_VIEWPORT.h} @(${FRAME_VIEWPORT.x},${FRAME_VIEWPORT.y}) борт ${FRAME_VIEWPORT.border}` : 'НЕ ЗАДАН'}`);
}
/** Совместимость: имя источника → { url, w, h }. Плюс id и audio для новых потребителей. */
const WIDGETS = {};
/** id → полная запись манифеста. */
const WIDGET_BY_ID = {};
/** имя источника → id. */
const ID_BY_NAME = {};
/** Нормализованная раскладка: сцена → упорядоченный массив entries. */
const SCENE_LAYOUT = {};
if (M) {
for (const w of M.widgets) {
const entry = {
id: String(w.id).toLowerCase(),
name: String(w.name),
url: String(w.path),
w: Math.max(1, Math.round(num(w.width, 1920))),
h: Math.max(1, Math.round(num(w.height, 1080))),
audio: w.audio === true
};
WIDGETS[entry.name] = { url: entry.url, w: entry.w, h: entry.h, id: entry.id, audio: entry.audio };
WIDGET_BY_ID[entry.id] = entry;
ID_BY_NAME[entry.name] = entry.id;
}
for (const scene of PACK_SCENES) {
const rows = Array.isArray(M.layout[scene]) ? M.layout[scene] : [];
SCENE_LAYOUT[scene] = rows
.map(r => ({
ref: String(r.ref || ''),
index: Math.max(0, Math.round(num(r.i, 0))),
x: num(r.x, 0),
y: num(r.y, 0),
sx: num(r.sx, 1),
sy: num(r.sy, 1),
crop: {
top: Math.max(0, Math.round(num(r.ct, 0))),
bottom: Math.max(0, Math.round(num(r.cb, 0))),
left: Math.max(0, Math.round(num(r.cl, 0))),
right: Math.max(0, Math.round(num(r.cr, 0)))
}
}))
.sort((a, b) => a.index - b.index);
}
}
/**
* Список выведенных из эксплуатации виджетов (секция retired манифеста).
* Точные имена источников, которые авто-настройка удаляет через RemoveInput.
*
* ЗАЩИТА: имя вне нашего namespace или совпадающее с АКТИВНЫМ виджетом пака
* отклоняется с ошибкой в журнале — удалить можно только то, что нам принадлежит
* и больше не используется.
*/
const RETIRED = (() => {
if (!M || !Array.isArray(M.retired)) return [];
const seen = new Set();
const out = [];
for (const r of M.retired) {
if (!isObj(r) || !r.id || !r.name) {
console.warn('[Layout] Запись retired невалидна — пропущена:', JSON.stringify(r));
continue;
}
const id = String(r.id).toLowerCase();
const name = String(r.name);
if (!name.startsWith(NAMESPACE)) {
console.error(`[Layout] retired «${id}»: имя «${name}» вне namespace «${NAMESPACE}» — запись отклонена`);
continue;
}
if (ID_BY_NAME[name]) {
console.error(`[Layout] retired «${id}»: имя «${name}» принадлежит АКТИВНОМУ виджету — запись отклонена`);
continue;
}
if (seen.has(name)) continue;
seen.add(name);
out.push({ id, name });
}
return out;
})();
if (RETIRED.length) {
console.log(`[Layout] Retired: ${RETIRED.map(r => r.id).join(', ')} — авто-настройка удалит эти источники из OBS`);
}
/* -------------------------------------------------------------- функции */
function isReady() { return Boolean(M); }
function getStatus() {
return {
ready: isReady(),
version: M ? M.version : 0,
path: MANIFEST_PATH,
widgets: Object.keys(WIDGET_BY_ID).length,
scenes: PACK_SCENES.length,
devices: Boolean(DEVICES),
retired: RETIRED.length,
error: LOAD_ERROR
};
}
function widgetById(id) { return WIDGET_BY_ID[String(id || '').toLowerCase()] || null; }
function widgetByName(name) { return WIDGETS[String(name || '')] || null; }
function widgetIdByName(name) { return ID_BY_NAME[String(name || '')] || null; }
/** Принадлежит ли имя нашему namespace (даже если виджета нет в манифесте). */
function isWidgetName(name) {
const s = String(name || '');
return Boolean(ID_BY_NAME[s]) || s.startsWith(NAMESPACE);
}
function isLayerName(name) { return String(name || '').startsWith(LAYER_PREFIX); }
/**
* URL браузер-источника. nocache НЕ добавляется по умолчанию:
* повторная авто-настройка не должна перезагружать все страницы разом.
*/
function browserUrl(id, port, stamp) {
const w = widgetById(id);
if (!w) return '';
const base = `http://localhost:${port}${w.url}`;
return stamp ? `${base}?nocache=${stamp}` : base;
}
/**
* Опознаёт «наш» URL: порт совпадает, путь ведёт к известному виджету.
* Принимает и /<id>/index.html, и /widgets/<id>/index.html.
*/
function parseWidgetUrl(urlStr, port) {
try {
const u = new URL(String(urlStr || ''));
if (String(u.port || '') !== String(port)) return null;
const m = u.pathname.match(/^\/(?:widgets\/)?([a-z0-9_-]+)\/index\.html$/i);
if (!m) return null;
const id = m[1].toLowerCase();
if (!WIDGET_BY_ID[id]) return null;
return id;
} catch (e) {
return null;
}
}
/** URL уже указывает на нужный виджет нужного порта? Тогда трогать его не нужно. */
function sameWidgetUrl(urlStr, port, id) {
return parseWidgetUrl(urlStr, port) === String(id || '').toLowerCase();
}
/**
* Ссылка раскладки → реальное имя источника в OBS.
* ctx: { webcam, screen, sysAudio, micAudio }
*/
function resolveRef(ref, ctx) {
const s = String(ref || '');
const [kind, key] = s.split(':');
if (kind === 'widget') { const w = widgetById(key); return w ? w.name : null; }
if (kind === 'audio') return key === 'mic' ? (ctx.micAudio || null) : (ctx.sysAudio || null);
if (kind === 'device') return key === 'screen' ? (ctx.screen || null) : (ctx.webcam || null);
return s || null;
}
/** Упорядоченный список имён источников сцены по манифесту (нерезолвнутые пропущены). */
function sceneSourceNames(scene, ctx) {
const rows = SCENE_LAYOUT[scene] || [];
const out = [];
for (const r of rows) {
const name = resolveRef(r.ref, ctx);
if (name && !out.includes(name)) out.push(name);
}
return out;
}
function entryFor(scene, sourceName, ctx) {
const rows = SCENE_LAYOUT[scene] || [];
for (const r of rows) {
if (resolveRef(r.ref, ctx) === sourceName) return r;
}
return null;
}
module.exports = {
MANIFEST_PATH,
COLLECTION_NAME,
PACK_SCENES,
SYS_AUDIO_SCENE,
MIC_AUDIO_SCENE,
LEGACY_AUDIO_SCENE,
BROWSER_CSS,
NAMESPACE,
LAYER_PREFIX,
EXTERNAL_PREFIX,
INPUT_KINDS,
DEVICES,
FRAME_VIEWPORT,
WIDGETS,
WIDGET_BY_ID,
SCENE_LAYOUT,
RETIRED,
isReady,
getStatus,
widgetById,
widgetByName,
widgetIdByName,
isWidgetName,
isLayerName,
browserUrl,
parseWidgetUrl,
sameWidgetUrl,
resolveRef,
sceneSourceNames,
entryFor
};