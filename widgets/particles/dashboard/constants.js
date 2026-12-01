/* ФАЙЛ: widgets/particles/dashboard/constants.js — v1 (общие данные дашборда неоновых частиц) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const PARTICLES_DEFAULTS = {
  enabled: true, count: 30, distance: 80, speed: 0.2, size: 100,
  glow: 60, links: 40, twinkle: 50, interactive: true, duo: false,
  color: '#ff007f', color2: '#00e5ff'
};
export const LIMITS = {
  count: [10, 100], distance: [25, 200], speed: [0.1, 2], size: [50, 200],
  glow: [0, 100], links: [0, 100], twinkle: [0, 100]
};

export const LIVE_TTL = 14000;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;
export const LOG_KEY = 'pt_particles_log_v1';
export const LOG_MAX = 60;
export const ARM_MS = 3000;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'pt-css-base', href: `widgets/particles/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'pt-css-stage', href: `widgets/particles/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'pt-css-panels', href: `widgets/particles/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const TARGETS = [
  { id: 'preview', label: 'Превью', title: 'Только превью лаунчера — на стрим ничего не уйдёт' },
  { id: 'obs', label: 'OBS', title: 'Только OBS — на живой стрим' },
  { id: 'all', label: 'Везде', title: 'И превью, и OBS' }
];

export const PRESETS = [
  { id: 'neon', label: 'Неон', color: '#ff007f', color2: '#00e5ff' },
  { id: 'acid', label: 'Кислота', color: '#00ff66', color2: '#ff007f' },
  { id: 'cyan', label: 'Циан', color: '#00e5ff', color2: '#9146ff' },
  { id: 'sunset', label: 'Закат', color: '#ff6a00', color2: '#ee0979' },
  { id: 'matrix', label: 'Матрица', color: '#00ff66', color2: '#00e5ff' },
  { id: 'lava', label: 'Лава', color: '#ff0050', color2: '#ff8c00' }
];

export const COMMANDS = [
  { cmd: '!particleson', copy: '!particleson on', title: 'Включить / выключить частицы: on, off (алиасы !particles, !частицы)' },
  { cmd: '!pcount', copy: '!pcount 30', title: 'Количество частиц (10–100)' },
  { cmd: '!pdist', copy: '!pdist 80', title: 'Длина связей между частицами (25–200)' },
  { cmd: '!pspeed', copy: '!pspeed 0.2', title: 'Скорость дрейфа (0.1–2.0)' },
  { cmd: '!pcolor', copy: '!pcolor #ff007f', title: 'Основной цвет частиц: hex' }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
export function clampNum(v, min, max, fb) { const n = parseFloat(v); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
export function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}
export function particlesOf(state) { return state.config.widgets.particles || {}; }
export function particlesEnabled(c) { return c.enabled === undefined ? true : isTrue(c.enabled); }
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