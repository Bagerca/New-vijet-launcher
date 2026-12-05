/* ФАЙЛ: widgets/blur/dashboard/constants.js — v2 (COVERAGE: на «Игре» заглушка теперь накрывает и камеру — вебка i3 ниже blur i4) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const BRAND_ACCENT = '#ff007f';
export const BLUR_DEFAULTS = { enabled: false, title: 'ПРИВАТНЫЙ РЕЖИМ', subtitle: 'Экран временно скрыт', accentColor: BRAND_ACCENT };
export const TITLE_MAX = 48;
export const SUB_MAX = 80;
export const LIVE_TTL = 14000;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'bl-css-base', href: `widgets/blur/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'bl-css-stage', href: `widgets/blur/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'bl-css-panels', href: `widgets/blur/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const PRESETS = [
  { id: 'pink', label: 'Розовый', color: '#ff007f' },
  { id: 'red', label: 'Красный', color: '#ff0050' },
  { id: 'cyan', label: 'Циан', color: '#00e5ff' },
  { id: 'green', label: 'Зелёный', color: '#00ff66' },
  { id: 'purple', label: 'Фиолетовый', color: '#9146ff' },
  { id: 'orange', label: 'Оранжевый', color: '#ff8c00' }
];

export const COMMANDS = [
  { cmd: '!blur', copy: '!blur on', title: 'Включить / выключить: on, off (без аргумента — переключить). Алиас: !блюр' },
  { cmd: '!blurtitle', copy: '!blurtitle ПРИВАТНЫЙ РЕЖИМ', title: 'Заголовок заглушки (до 48 символов)' },
  { cmd: '!blursub', copy: '!blursub Экран временно скрыт', title: 'Подзаголовок (до 80 символов)' },
  { cmd: '!blurc', copy: '!blurc #ff007f', title: 'Неоновый цвет: hex' }
];

/* Честное покрытие сцен по data/pack-manifest.json — дашборд лейаут не меняет.
   v2: на «Игре» вебка перенесена НИЖЕ заглушки (i3 против i4) — приватный режим
   скрывает камеру на обеих рабочих сценах, поведение согласовано. */
export const COVERAGE = [
  {
    scene: 'Начало / Конец',
    hides: 'экран ожидания, чат, плеер, шкалу цели, соцсети и таймер',
    stays: 'алерты, shoutout, летящие смайлы и TTS остаются поверх'
  },
  {
    scene: 'Игра',
    hides: 'игровой захват, чат и камеру',
    stays: 'рамка, счётчик смертей и инфопанели остаются поверх'
  },
  {
    scene: 'Общение',
    hides: 'камеру и фон',
    stays: 'чат, плеер, рамка и инфопанели остаются поверх'
  }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }

export function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

export function blurOf(state) { return state.config.widgets.blur || {}; }
export function blurEnabled(c) { return c.enabled === undefined ? BLUR_DEFAULTS.enabled : isTrue(c.enabled); }
export function blurTitle(c) { return String(c.title ?? BLUR_DEFAULTS.title).slice(0, TITLE_MAX); }
export function blurSubtitle(c) { return String(c.subtitle ?? BLUR_DEFAULTS.subtitle).slice(0, SUB_MAX); }

export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}