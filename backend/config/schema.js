/* ФАЙЛ: backend/config/schema.js — v2
 * СХЕМА КОНФИГА: единый источник правды для бэкенда.
 *
 * Откуда берётся схема:
 *   data/widgetsManifest.js  — типы контролов, их дефолты и границы min/max;
 *   data/configContract.js   — корень, структурированные поля, legacy-ключи, миграции.
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v1.1 (Фаза C):
 *  1. РАСХОЖДЕНИЕ №1 ЗАКРЫТО. diff() на атомарном пути при удалении отдавал
 *     undefined, а клиентский diffOps — null. Серверный opsToObject затем
 *     пропускал undefined, и ключ НЕ удалялся: applyOps ∘ diff ≠ identity.
 *     Теперь оба отдают null, round-trip корректен.
 *  2. ГРАНИЦЫ ЧИСЕЛ. min/max берутся из манифеста и применяются в normalize().
 *     Раньше сервер принимал volume: 9999 — виджет клампил на чтении, конфиг
 *     оставался грязным. Теперь предел один на всех.
 *
 * ГЛАВНЫЙ ИНВАРИАНТ сохранён: normalize() всегда возвращает ПОЛНЫЙ конфиг.
 * Отсутствие ключа виджета не может «спрятать» виджет навсегда.
 *
 * Если манифест не загрузился — passthrough: конфиг сохраняется как есть,
 * ничего не удаляется, ошибка видна в логах и /api/ping.
 */
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
const MANIFEST_FILE = path.join(ROOT, 'data', 'widgetsManifest.js');
const CONTRACT_FILE = path.join(ROOT, 'data', 'configContract.js');
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const SERVICE_ROOT_KEYS = new Set(['rev']);

const state = {
  ready: false,
  passthrough: true,
  contract: null,
  widgets: new Map(),
  atomic: new Set(),
  errors: [],
  loadedAt: 0
};

/* ------------------------------------------------------------------ утилиты */
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  if (value === null || typeof value !== 'object') return value;
  try { return structuredClone(value); }
  catch (e) { return JSON.parse(JSON.stringify(value)); }
}

function toBool(value, fallback) {
  if (value === undefined || value === null || value === '') return Boolean(fallback);
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
}

function toNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : Number(fallback) || 0;
}

function toStringValue(value, fallback) {
  if (value === undefined || value === null) return String(fallback ?? '');
  return String(value);
}

/** Граница контрола: null означает «не задана». Number(null) === 0, поэтому guard явный. */
function bound(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

async function loadEsm(file) {
  return import(pathToFileURL(file).href);
}

/* -------------------------------------------------------------- загрузка */
/** Загружает контракт и манифест. Никогда не бросает: при сбое уходит в passthrough. */
async function init() {
  if (state.ready) return getStatus();
  state.errors = [];
  try {
    const contract = await loadEsm(CONTRACT_FILE);
    state.contract = {
      CONFIG_VERSION: Number(contract.CONFIG_VERSION) || 1,
      PROTOCOL_VERSION: Number(contract.PROTOCOL_VERSION) || 1,
      ROOT_FIELDS: isPlainObject(contract.ROOT_FIELDS) ? contract.ROOT_FIELDS : {},
      MASTER_KEYS: Array.isArray(contract.MASTER_KEYS) ? contract.MASTER_KEYS : [],
      STRUCTURED: isPlainObject(contract.STRUCTURED) ? contract.STRUCTURED : {},
      EXTRA_FIELDS: isPlainObject(contract.EXTRA_FIELDS) ? contract.EXTRA_FIELDS : {},
      MIGRATIONS: Array.isArray(contract.MIGRATIONS) ? contract.MIGRATIONS : []
    };
    console.log(`[Schema] Контракт загружен: v${state.contract.CONFIG_VERSION}, протокол v${state.contract.PROTOCOL_VERSION}`);
  } catch (e) {
    state.errors.push(`configContract.js: ${e.message}`);
    console.error('[Schema] Контракт не загрузился, работаю в passthrough:', e.message);
    return getStatus();
  }

  try {
    const mod = await loadEsm(MANIFEST_FILE);
    const manifest = Array.isArray(mod.widgetsManifest) ? mod.widgetsManifest : null;
    if (!manifest || manifest.length === 0) throw new Error('widgetsManifest пуст или не экспортирует массив');
    buildWidgets(manifest);
    state.passthrough = false;
    state.ready = true;
    state.loadedAt = Date.now();
    const bounded = countBounded();
    console.log(`[Schema] Манифест загружен: ${state.widgets.size} виджетов, ${state.atomic.size} атомарных путей, ${bounded} числовых границ`);
  } catch (e) {
    state.errors.push(`widgetsManifest.js: ${e.message}`);
    console.error('[Schema] Манифест не загрузился — PASSTHROUGH (конфиг сохраняется как есть):', e.message);
    console.error('[Schema] Проверь целостность data/widgetsManifest.js и widgets/media/media-db.js');
  }
  return getStatus();
}

function buildWidgets(manifest) {
  state.widgets.clear();
  state.atomic.clear();
  for (const widget of manifest) {
    if (!widget || !widget.id) continue;
    const id = String(widget.id).toLowerCase();
    const controls = new Map();
    for (const control of widget.controls || []) {
      if (!control || control.type === 'button' || !control.key) continue;
      controls.set(String(control.key), {
        type: String(control.type),
        default: control.default,
        min: bound(control.min),
        max: bound(control.max)
      });
    }
    const structured = state.contract.STRUCTURED[id] || {};
    const extra = state.contract.EXTRA_FIELDS[id] || {};
    for (const key of Object.keys(structured)) {
      state.atomic.add(`widgets.${id}.${key}`);
    }
    state.widgets.set(id, { id, controls, structured, extra });
  }
}

function countBounded() {
  let n = 0;
  for (const spec of state.widgets.values()) {
    for (const c of spec.controls.values()) {
      if (c.min !== null || c.max !== null) n++;
    }
  }
  return n;
}

function getStatus() {
  return {
    ready: state.ready,
    passthrough: state.passthrough,
    version: state.contract ? state.contract.CONFIG_VERSION : 0,
    protocol: state.contract ? state.contract.PROTOCOL_VERSION : 1,
    widgets: state.widgets.size,
    atomicPaths: state.atomic.size,
    boundedControls: countBounded(),
    errors: state.errors.slice(),
    loadedAt: state.loadedAt
  };
}

function isReady() { return state.ready; }
function isPassthrough() { return state.passthrough; }
function protocolVersion() { return state.contract ? state.contract.PROTOCOL_VERSION : 1; }
function widgetIds() { return Array.from(state.widgets.keys()); }

/* -------------------------------------------------------------- дефолты */
/** Полный конфиг по умолчанию (без rev — его назначает менеджер). */
function defaults() {
  const out = { version: state.contract ? state.contract.CONFIG_VERSION : 1, widgets: {} };
  if (!state.contract) return out;
  for (const [key, spec] of Object.entries(state.contract.ROOT_FIELDS)) {
    out[key] = spec.default;
  }
  for (const [id, spec] of state.widgets) {
    out.widgets[id] = widgetDefaults(spec);
  }
  return out;
}

function widgetDefaults(spec) {
  const out = {};
  for (const [key, control] of spec.controls) out[key] = clone(control.default);
  for (const [key, struct] of Object.entries(spec.structured)) out[key] = clone(struct.default);
  for (const [key, field] of Object.entries(spec.extra)) out[key] = field.default;
  return out;
}

/* ------------------------------------------------------------ нормализация */
function normalizeControl(control, value) {
  switch (control.type) {
    case 'checkbox':
      return toBool(value, control.default);
    case 'number':
    case 'range': {
      const n = toNumber(value, control.default);
      if (control.min !== null && n < control.min) return control.min;
      if (control.max !== null && n > control.max) return control.max;
      return n;
    }
    default:
      return toStringValue(value, control.default);
  }
}

function normalizeStructured(struct, value) {
  if (struct.kind === 'list') return Array.isArray(value) ? clone(value) : clone(struct.default);
  if (struct.kind === 'map') return isPlainObject(value) ? clone(value) : clone(struct.default);
  return value === undefined ? clone(struct.default) : clone(value);
}

function applyMigrations(widgetId, obj, warnings) {
  if (!state.contract) return;
  for (const migration of state.contract.MIGRATIONS) {
    if (migration.widget !== widgetId) continue;
    if (!Object.prototype.hasOwnProperty.call(obj, migration.from)) continue;
    const legacy = obj[migration.from];
    if (obj[migration.to] === undefined && typeof migration.transform === 'function') {
      try {
        const next = migration.transform(legacy, obj);
        if (next !== undefined) obj[migration.to] = next;
      } catch (e) {
        warnings.push(`Миграция ${migration.id} не применена: ${e.message}`);
      }
    }
    delete obj[migration.from];
    warnings.push(`Миграция ${migration.id}: ${migration.from} → ${migration.to}`);
  }
}

/**
 * Приводит любой объект к полному валидному конфигу.
 * Неизвестные ключи и виджеты СОХРАНЯЮТСЯ (обратная и прямая совместимость).
 */
function normalize(raw) {
  const warnings = [];
  const source = isPlainObject(raw) ? raw : {};

  if (state.passthrough) {
    const out = clone(source);
    if (!isPlainObject(out.widgets)) out.widgets = {};
    if (out.version === undefined) out.version = state.contract ? state.contract.CONFIG_VERSION : 1;
    return { config: out, warnings };
  }

  const out = clone(source);
  out.version = state.contract.CONFIG_VERSION;

  for (const [key, spec] of Object.entries(state.contract.ROOT_FIELDS)) {
    out[key] = spec.type === 'string' ? toStringValue(out[key], spec.default) : out[key];
  }

  if (!isPlainObject(out.widgets)) out.widgets = {};

  for (const [id, spec] of state.widgets) {
    const current = isPlainObject(out.widgets[id]) ? out.widgets[id] : {};
    applyMigrations(id, current, warnings);
    for (const [key, control] of spec.controls) {
      const before = current[key];
      const after = normalizeControl(control, before);
      if ((control.type === 'number' || control.type === 'range')
        && before !== undefined && Number.isFinite(Number(before)) && Number(before) !== after) {
        warnings.push(`Граница ${id}.${key}: ${before} → ${after} (манифест ${control.min}…${control.max})`);
      }
      current[key] = after;
    }
    for (const [key, struct] of Object.entries(spec.structured)) {
      current[key] = normalizeStructured(struct, current[key]);
    }
    for (const [key, field] of Object.entries(spec.extra)) {
      current[key] = field.type === 'string' ? toStringValue(current[key], field.default) : current[key];
    }
    out.widgets[id] = current;
  }

  return { config: out, warnings };
}

/** Лёгкая проверка уже нормализованного конфига — для диагностики. */
function validate(config) {
  const errors = [];
  const warnings = [];
  if (!isPlainObject(config)) { errors.push('Корень конфига не объект'); return { errors, warnings }; }
  if (!isPlainObject(config.widgets)) errors.push('Поле widgets не объект');
  else if (!state.passthrough) {
    for (const id of state.widgets.keys()) {
      if (!isPlainObject(config.widgets[id])) warnings.push(`Виджет «${id}» отсутствует в конфиге`);
    }
  }
  return { errors, warnings };
}

/* -------------------------------------------------------------- слияние */
function isAtomic(pathStr) { return state.atomic.has(pathStr); }

function mergeInto(target, source, trail) {
  if (!isPlainObject(source)) return;
  for (const key of Object.keys(source)) {
    if (UNSAFE.has(key)) continue;
    const trailNext = trail.concat(key);
    const pathStr = trailNext.join('.');
    const value = source[key];
    if (value === undefined) continue;
    if (value === null) { delete target[key]; continue; }
    if (isAtomic(pathStr) || Array.isArray(value) || !isPlainObject(value)) {
      target[key] = clone(value);
      continue;
    }
    if (!isPlainObject(target[key])) target[key] = {};
    mergeInto(target[key], value, trailNext);
  }
}

/** Слияние патча в базу. Атомарные пути и массивы заменяются целиком. */
function merge(base, patch) {
  const out = clone(isPlainObject(base) ? base : {});
  mergeInto(out, patch, []);
  return out;
}

/** ops (path → value) → вложенный объект. null означает удаление ключа. */
function opsToObject(ops) {
  const out = {};
  if (!isPlainObject(ops)) return out;
  for (const [pathStr, value] of Object.entries(ops)) {
    const parts = String(pathStr).split('.').filter(Boolean);
    if (!parts.length || parts.some(p => UNSAFE.has(p))) continue;
    let node = out;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!isPlainObject(node[parts[i]])) node[parts[i]] = {};
      node = node[parts[i]];
    }
    node[parts[parts.length - 1]] = clone(value);
  }
  return out;
}

/** Применение патча путей к конфигу. Возвращает новый объект. */
function applyOps(config, ops) {
  return merge(config, opsToObject(ops));
}

/** Разница двух конфигов в виде ops. Служебный rev в патч не попадает. */
function diff(prev, next, trail, out) {
  const a = isPlainObject(prev) ? prev : {};
  const b = isPlainObject(next) ? next : {};
  const acc = out || {};
  const base = trail || [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

  for (const key of keys) {
    if (UNSAFE.has(key)) continue;
    if (base.length === 0 && SERVICE_ROOT_KEYS.has(key)) continue;
    const trailNext = base.concat(key);
    const pathStr = trailNext.join('.');
    const left = a[key];
    const right = b[key];

    if (isAtomic(pathStr)) {
      if (JSON.stringify(left) !== JSON.stringify(right)) {
        // null, а не undefined: иначе opsToObject пропустит патч и ключ не удалится.
        acc[pathStr] = right === undefined ? null : clone(right);
      }
      continue;
    }
    if (isPlainObject(left) && isPlainObject(right)) {
      diff(left, right, trailNext, acc);
      continue;
    }
    if (right === undefined && left !== undefined) { acc[pathStr] = null; continue; }
    if (JSON.stringify(left) !== JSON.stringify(right)) acc[pathStr] = clone(right);
  }
  return acc;
}

module.exports = {
  init,
  isReady,
  isPassthrough,
  getStatus,
  protocolVersion,
  widgetIds,
  defaults,
  normalize,
  validate,
  merge,
  applyOps,
  opsToObject,
  diff,
  clone,
  isPlainObject
};