/* ФАЙЛ: widgets/emotes/dashboard/constants.js — v1 (общие данные дашборда летящих смайлов) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const EMOTES_DEFAULTS = { enabled: true, mode: 'bubble', maxEmotes: 20, size: 100, speed: 100, glow: 60, blur: 40, sway: 60 };
export const LIMITS = { maxEmotes: [1, 40], size: [60, 200], speed: [50, 200], glow: [0, 100], blur: [0, 100], sway: [0, 100] };
export const MODES = [
  { id: 'bubble', label: 'Пузыри', title: 'Плавное всплытие снизу вверх' },
  { id: 'fountain', label: 'Фонтан', title: 'Резкий взрыв из центра' }
];
export const LIVE_TTL = 14000;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;
export const LOG_KEY = 'em_emotes_log_v1';
export const LOG_MAX = 60;
export const ARM_MS = 3000;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'em-css-base', href: `widgets/emotes/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'em-css-stage', href: `widgets/emotes/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'em-css-panels', href: `widgets/emotes/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const TARGETS = [
  { id: 'preview', label: 'Превью', title: 'Только превью лаунчера' },
  { id: 'obs', label: 'OBS', title: 'Только OBS — на живой стрим' },
  { id: 'all', label: 'Везде', title: 'И превью, и OBS' }
];

const tw = (id, count, name) => ({ url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/3.0`, count, name });
export const PRESETS = [
  { id: 'kappa', label: 'Kappa ×6', emotes: [tw('25', 6, 'Kappa')] },
  { id: 'lul', label: 'LUL ×6', emotes: [tw('425618', 6, 'LUL')] },
  { id: 'hype', label: 'Микс ×10', emotes: [tw('25', 4, 'Kappa'), tw('425618', 3, 'LUL'), tw('1902', 3, 'Keepo')] },
  { id: 'love', label: 'Сердца ×8', emotes: [tw('41', 8, 'Kreygasm')] },
  { id: 'seven', label: '7TV ×4', emotes: [{ url: 'https://cdn.7tv.app/emote/60ae3e54259ac5a73e56c426/2x.webp', count: 4, name: '7TV' }] }
];
export const STORM = [
  [tw('25', 5, 'Kappa')],
  [tw('425618', 5, 'LUL')],
  [tw('1902', 4, 'Keepo')],
  [tw('41', 5, 'Kreygasm')],
  [tw('25', 3, 'Kappa'), tw('425618', 3, 'LUL')]
];

export const COMMANDS = [
  { cmd: '!emoteson', copy: '!emoteson on', title: 'Показать / скрыть смайлы: on, off (алиасы !emotes, !смайлы)' },
  { cmd: '!emotesmode', copy: '!emotesmode fountain', title: 'Режим анимации: bubble, fountain' },
  { cmd: '!emotesmax', copy: '!emotesmax 20', title: 'Максимум смайлов за одно сообщение (1–40)' },
  { cmd: '!emotesclear', copy: '!emotesclear', title: 'Убрать все смайлы с экрана' }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
export function emotesOf(state) { return state.config.widgets.emotes || {}; }
export function emotesEnabled(c) { return c.enabled === undefined ? true : isTrue(c.enabled); }
export function modeOf(c) { return c.mode === 'fountain' ? 'fountain' : 'bubble'; }
export function fmtInt(n) { try { return (Number(n) || 0).toLocaleString('ru-RU'); } catch (e) { return String(Number(n) || 0); } }
export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}
export function val(id, fb = '') { const el = document.getElementById(id); return el ? el.value : fb; }
export function paintRange(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const value = Number(input.value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}