/* ФАЙЛ: js/utils/configOps.js — v2
 * КЛИЕНТСКАЯ ПАТЧ-АЛГЕБРА КОНФИГА (зеркало backend/config/schema.js).
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v1 (Фаза C):
 *  РАСХОЖДЕНИЕ №2 ЗАКРЫТО. opsToObject пропускал значения null, из-за чего
 *  связка opsToObject → mergeConfigs не удаляла ключ, а серверная удаляла.
 *  Теперь null кладётся в объект, и mergeConfigs его вырезает — как на сервере.
 *  Единая семантика: null = удаление ключа.
 *
 * Атомарные пути (словари/списки, заменяемые целиком) выводятся из
 * data/configContract.js — того же контракта, который читает бэкенд.
 *
 * Модуль чистый: без DOM, без Node API. Работает и в лаунчере, и в виджете.
 */
import { STRUCTURED, UNSAFE_KEYS } from '../../data/configContract.js';

const UNSAFE = new Set(
  Array.isArray(UNSAFE_KEYS) && UNSAFE_KEYS.length
    ? UNSAFE_KEYS
    : ['__proto__', 'constructor', 'prototype']
);

/** Служебные ключи корня: клиент их не пишет. */
const SERVICE_ROOT_KEYS = new Set(['rev']);

/** Пути, которые заменяются целиком, а не сливаются по ключам. */
export const ATOMIC_PATHS = (() => {
  const set = new Set();
  const src = isPlainObject(STRUCTURED) ? STRUCTURED : {};
  for (const [widgetId, fields] of Object.entries(src)) {
    if (!isPlainObject(fields)) continue;
    for (const key of Object.keys(fields)) {
      set.add(`widgets.${String(widgetId).toLowerCase()}.${key}`);
    }
  }
  return set;
})();

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function cloneValue(value) {
  if (value === null || typeof value !== 'object') return value;
  try { return structuredClone(value); }
  catch (e) {
    try { return JSON.parse(JSON.stringify(value)); }
    catch (e2) {
      console.warn('[configOps] Не удалось клонировать значение, отдаю как есть:', e2.message);
      return value;
    }
  }
}

export function isAtomicPath(pathStr) { return ATOMIC_PATHS.has(String(pathStr || '')); }
export function splitPath(pathStr) { return String(pathStr || '').split('.').filter(Boolean); }

function sameJson(a, b) {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); }
  catch (e) { return false; }
}

/** Установка значения по dotted-пути. Мутирует target. Unsafe-ключи игнорируются. */
export function setByPath(target, pathStr, value) {
  const parts = splitPath(pathStr);
  if (!parts.length || parts.some(p => UNSAFE.has(p))) return false;
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(node[parts[i]])) node[parts[i]] = {};
    node = node[parts[i]];
  }
  node[parts[parts.length - 1]] = value;
  return true;
}

/** Удаление листа по dotted-пути. Мутирует target. */
export function deleteByPath(target, pathStr) {
  const parts = splitPath(pathStr);
  if (!parts.length || parts.some(p => UNSAFE.has(p))) return false;
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(node[parts[i]])) return false;
    node = node[parts[i]];
  }
  delete node[parts[parts.length - 1]];
  return true;
}

function mergeInto(target, source, trail) {
  if (!isPlainObject(source)) return;
  for (const key of Object.keys(source)) {
    if (UNSAFE.has(key)) continue;
    const trailNext = trail.concat(key);
    const pathStr = trailNext.join('.');
    const value = source[key];
    if (value === undefined) continue;
    if (value === null) { delete target[key]; continue; }
    if (isAtomicPath(pathStr) || Array.isArray(value) || !isPlainObject(value)) {
      target[key] = cloneValue(value);
      continue;
    }
    if (!isPlainObject(target[key])) target[key] = {};
    mergeInto(target[key], value, trailNext);
  }
}

/** Слияние патча в базу. Возвращает НОВЫЙ объект, база не мутируется. */
export function mergeConfigs(base, patch) {
  const out = cloneValue(isPlainObject(base) ? base : {});
  mergeInto(out, patch, []);
  return out;
}

export function mergeAll(...sources) {
  return sources.reduce((acc, src) => mergeConfigs(acc, src), {});
}

/**
 * ops (path → value) → вложенный объект.
 * null СОХРАНЯЕТСЯ как значение: его вырежет mergeConfigs. Паритет с сервером.
 */
export function opsToObject(ops) {
  const out = {};
  if (!isPlainObject(ops)) return out;
  for (const [pathStr, value] of Object.entries(ops)) {
    setByPath(out, pathStr, cloneValue(value));
  }
  return out;
}

/** Применение патча путей. null удаляет ключ. Возвращает новый объект. */
export function applyOps(config, ops) {
  const out = cloneValue(isPlainObject(config) ? config : {});
  if (!isPlainObject(ops)) return out;
  for (const [pathStr, value] of Object.entries(ops)) {
    if (value === null) deleteByPath(out, pathStr);
    else setByPath(out, pathStr, cloneValue(value));
  }
  return out;
}

/**
 * Разница двух конфигов в виде плоского патча.
 * @param {object} prev
 * @param {object} next
 * @param {object} options { root: 'widgets.chat', skipKeys: ['rev'] }
 */
export function diffOps(prev, next, options = {}) {
  const out = {};
  const skip = new Set(Array.isArray(options.skipKeys) ? options.skipKeys : []);
  const base = splitPath(options.root || '');

  const walk = (a, b, trail) => {
    const leftObj = isPlainObject(a) ? a : {};
    const rightObj = isPlainObject(b) ? b : {};
    const keys = new Set([...Object.keys(leftObj), ...Object.keys(rightObj)]);
    for (const key of keys) {
      if (UNSAFE.has(key)) continue;
      if (trail.length === 0 && (skip.has(key) || SERVICE_ROOT_KEYS.has(key))) continue;
      const trailNext = trail.concat(key);
      const pathStr = trailNext.join('.');
      const left = leftObj[key];
      const right = rightObj[key];

      if (isAtomicPath(pathStr)) {
        if (!sameJson(left, right)) out[pathStr] = right === undefined ? null : cloneValue(right);
        continue;
      }
      if (isPlainObject(left) && isPlainObject(right)) {
        walk(left, right, trailNext);
        continue;
      }
      if (right === undefined) {
        if (left !== undefined) out[pathStr] = null;
        continue;
      }
      if (Array.isArray(right) || !isPlainObject(right)) {
        if (!sameJson(left, right)) out[pathStr] = cloneValue(right);
        continue;
      }
      out[pathStr] = cloneValue(right);
    }
  };

  walk(prev, next, base);
  return out;
}

export function countOps(ops) { return isPlainObject(ops) ? Object.keys(ops).length : 0; }