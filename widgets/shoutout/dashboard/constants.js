/* ФАЙЛ: widgets/shoutout/dashboard/constants.js — v1 (общие данные дашборда рекламы стримера) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const SHOUTOUT_DEFAULTS = { duration: 8, soundEnabled: true, volume: 50 };
export const LIMITS = { duration: [2, 30], volume: [0, 100] };
export const QUEUE_MAX = 12;
export const LIVE_TTL = 14000;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;
export const LOG_KEY = 'so_shoutout_log_v1';
export const LOG_MAX = 60;
export const ARM_MS = 3000;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'so-css-base', href: `widgets/shoutout/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'so-css-stage', href: `widgets/shoutout/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'so-css-panels', href: `widgets/shoutout/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const TARGETS = [
  { id: 'preview', label: 'Превью', title: 'Только превью лаунчера — на стрим ничего не уйдёт' },
  { id: 'obs', label: 'OBS', title: 'Только OBS — на живой стрим' },
  { id: 'all', label: 'Везде', title: 'И превью, и OBS' }
];

export const PRESETS = [
  { id: 'own', label: 'Свой канал', user: 'ksusha__sher' },
  { id: 'buster', label: 'Buster', user: 'buster' },
  { id: 's1mple', label: 's1mple', user: 's1mple' },
  { id: 'twitch', label: 'Twitch', user: 'twitch' }
];

export const COMMANDS = [
  { cmd: '!so', copy: '!so @ksusha__sher', title: 'Показать рекомендацию канала. Алиас: !shoutout' },
  { cmd: '!sodur', copy: '!sodur 8', title: 'Длительность показа в секундах (2–30)' },
  { cmd: '!soskip', copy: '!soskip', title: 'Пропустить текущую карточку' },
  { cmd: '!soclear', copy: '!soclear', title: 'Очистить очередь рекомендаций' }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }

export function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

export function cleanLogin(raw) {
  const s = String(raw ?? '').trim().replace(/^@+/, '').split(/[\s,/]+/)[0].toLowerCase();
  return /^[a-z0-9_]{2,28}$/.test(s) ? s : null;
}

export function shoutoutOf(state) { return state.config.widgets.shoutout || {}; }
export function durationOf(c) { return clampInt(c.duration, LIMITS.duration[0], LIMITS.duration[1], SHOUTOUT_DEFAULTS.duration); }
export function soundOnOf(c) { return c.soundEnabled === undefined ? SHOUTOUT_DEFAULTS.soundEnabled : isTrue(c.soundEnabled); }
export function volumeOf(c) { return clampInt(c.volume, LIMITS.volume[0], LIMITS.volume[1], SHOUTOUT_DEFAULTS.volume); }

export function fmtInt(n) {
  try { return (Number(n) || 0).toLocaleString('ru-RU'); }
  catch (e) { return String(Number(n) || 0); }
}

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