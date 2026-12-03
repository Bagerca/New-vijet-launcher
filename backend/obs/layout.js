/* ФАЙЛ: backend/obs/layout.js — v5
 * АДАПТЕР МАНИФЕСТА РАСКЛАДКИ. Единственный источник правды — data/pack-manifest.json.
 *
 * Зачем: раньше имена источников, URL, размеры и z-порядок жили в двух местах
 * (layout.js и sceneManager.js) и неизбежно расходились. Теперь всё в JSON,
 * а этот модуль только читает его, валидирует и отдаёт производные структуры.
 *
 * ГЛАВНЫЙ ИНВАРИАНТ: если манифест не загрузился — модуль отдаёт пустые структуры
 * и isReady() === false. Авто-настройка и «починка источника» в этом случае
 * ОТКАЗЫВАЮТСЯ работать, а не действуют наугад. Ничего не удаляется.
 *
 * Совместимость: PACK_SCENES, BROWSER_CSS, WIDGETS, INPUT_KINDS, *_AUDIO_SCENE
 * сохранены — их читают composite.js, exportLayout.js и setupScenes.js.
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

/** Совместимость: имя источника → { url, w, h }. Плюс id и audio для новых потребителей. */
const WIDGETS = {};
/** id → полная запись манифеста. */
const WIDGET_BY_ID = {};
/** имя источника → id. */
const ID_BY_NAME = {};

/** Нормализованная раскладка: сцена → упорядоченный массивentries. */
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

/* -------------------------------------------------------------- функции */

function isReady() { return Boolean(M); }

function getStatus() {
  return {
    ready: isReady(),
    version: M ? M.version : 0,
    path: MANIFEST_PATH,
    widgets: Object.keys(WIDGET_BY_ID).length,
    scenes: PACK_SCENES.length,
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
 * Принимает и /<id>/index.html, и /widgets/<id>/index.html — после переноса
 * обёртки пути могли измениться, и старые источники не должны становиться «чужими».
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
  WIDGETS,
  WIDGET_BY_ID,
  SCENE_LAYOUT,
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