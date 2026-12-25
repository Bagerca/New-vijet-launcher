// ФАЙЛ: data/themes/newyear/patch.js
/* ФАЙЛ: data/themes/newyear/patch.js — v1
 * ПАЛИТРА И ПАТЧ-АЛГЕБРА НОВОГОДНЕЙ ТЕМЫ.
 *
 * NEWYEAR_PALETTE / NEWYEAR_FALLBACK СОБИРАЮТСЯ из реестра модификаторов
 * (modifiers.js) один раз при загрузке модуля. Реестр — единственный
 * источник правды о перекрашиваемых путях; сборка валидирует записи
 * (уникальные id и пути, hex-цвета) и предупреждает о_bad-записях в консоль,
 * пропуская их, — сломанный модификатор не роняет тему целиком.
 *
 * Патчи атомарны и явные: применение пишет theme.id + theme.paletteVersion,
 * откат возвращает строковые значения по снимку (или фирменным дефолтам).
 * Версию читает js/theme/themeManager.js: активная тема с устаревшей
 * палитрой до-применяет патч один раз — так новые модификаторы доезжают
 * до уже включённой темы без ручного переключения.
 *
 * Чистый модуль: без DOM и без Node API, читают оба рантайма.
 */
import { NEWYEAR_ID, NEWYEAR_OFF } from './colors.js';
import { COLOR_MODIFIERS, NEWYEAR_PALETTE_VERSION } from './modifiers.js';

const LOG = '[NewYear]';
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const HEX_RE = /^#[0-9a-f]{6}$/i;

/* ------------------------------------------------------------------ утилиты */
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function splitPath(pathStr) {
  return String(pathStr || '').split('.').filter(Boolean);
}

function getByPath(obj, pathStr) {
  let node = obj;
  for (const key of splitPath(pathStr)) {
    if (!isPlainObject(node)) return undefined;
    node = node[key];
  }
  return node;
}

function setByPath(target, pathStr, value) {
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

/* ------------------------------------------------- сборка палитры из реестра */
function buildPalette() {
  const palette = {};
  const fallback = {};
  const seenIds = new Set();
  let skipped = 0;

  for (const mod of COLOR_MODIFIERS) {
    if (!mod || !mod.id) {
      skipped++;
      console.warn(`${LOG} модификатор без id — пропущен`);
      continue;
    }
    if (seenIds.has(mod.id)) {
      skipped++;
      console.warn(`${LOG} дубликат id модификатора «${mod.id}» — пропущен`);
      continue;
    }
    seenIds.add(mod.id);

    const targets = Array.isArray(mod.targets) ? mod.targets : [];
    for (const t of targets) {
      if (!t || typeof t.path !== 'string' || !t.path) {
        skipped++;
        console.warn(`${LOG} ${mod.id}: target без path — пропущен`);
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(palette, t.path)) {
        skipped++;
        console.warn(`${LOG} ${mod.id}: путь «${t.path}» уже занят другим модификатором — пропущен`);
        continue;
      }
      if (!HEX_RE.test(String(t.color || ''))) {
        skipped++;
        console.warn(`${LOG} ${mod.id}: некорректный color «${t.color}» для ${t.path} — пропущен`);
        continue;
      }
      if (!HEX_RE.test(String(t.fallback || ''))) {
        skipped++;
        console.warn(`${LOG} ${mod.id}: некорректный fallback «${t.fallback}» для ${t.path} — пропущен`);
        continue;
      }
      palette[t.path] = t.color;
      fallback[t.path] = t.fallback;
    }
  }

  const paths = Object.keys(palette).length;
  console.log(`${LOG} палитра v${NEWYEAR_PALETTE_VERSION}: ${paths} путей из ${seenIds.size} модификаторов${skipped ? `, пропущено записей: ${skipped}` : ''}`);
  return { palette: Object.freeze(palette), fallback: Object.freeze(fallback) };
}

const built = buildPalette();

/** Перекрашиваемые поверхности: путь конфига → новогодний цвет. */
export const NEWYEAR_PALETTE = built.palette;

/** Фирменные дефолты для отката, если снимок прежних цветов потерян. */
export const NEWYEAR_FALLBACK = built.fallback;

/* ---------------------------------------------------------------- публичное */
export function isNewYear(config) {
  return Boolean(
    isPlainObject(config) &&
    isPlainObject(config.theme) &&
    config.theme.id === NEWYEAR_ID
  );
}

export function collectSnapshot(config) {
  const values = {};
  for (const path of Object.keys(NEWYEAR_PALETTE)) {
    const value = getByPath(config, path);
    if (typeof value === 'string' && value) values[path] = value;
  }
  return values;
}

export function buildApplyPatch() {
  const patch = {
    theme: {
      id: NEWYEAR_ID,
      appliedAt: Date.now(),
      paletteVersion: NEWYEAR_PALETTE_VERSION
    }
  };
  for (const [path, color] of Object.entries(NEWYEAR_PALETTE)) setByPath(patch, path, color);
  return patch;
}

export function buildRestorePatch(values) {
  const snapshot = isPlainObject(values) ? values : {};
  const patch = {
    theme: {
      id: NEWYEAR_OFF,
      appliedAt: Date.now(),
      paletteVersion: 0
    }
  };
  for (const path of Object.keys(NEWYEAR_PALETTE)) {
    const saved = snapshot[path];
    const value = (typeof saved === 'string' && saved) ? saved : NEWYEAR_FALLBACK[path];
    setByPath(patch, path, value);
  }
  return patch;
}