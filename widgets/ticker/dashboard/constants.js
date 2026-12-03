/* ФАЙЛ: widgets/ticker/dashboard/constants.js — v1.1 (целостность: восстановлена регулярка parseMessages, вычищен CJK-мусор в пресете «Правила») */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const SPEED_MIN = 20;
export const SPEED_MAX = 600;
export const INT_MIN = 5;
export const INT_MAX = 600;
export const INT_RANGE_MAX = 180;
export const LIVE_TTL = 14000;
export const WIDGET_W = 860;
export const WIDGET_H = 120;
export const LOG_KEY = 'tk_ticker_log_v1';
export const LOG_MAX = 60;
export const ARM_MS = 3000;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'tk-css-base', href: `widgets/ticker/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'tk-css-stage', href: `widgets/ticker/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'tk-css-panels', href: `widgets/ticker/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const COMMANDS = [
  { cmd: '!ticker', copy: '!ticker on', title: 'Показать / скрыть строку: on, off (без аргумента — переключить)' },
  { cmd: '!tickerspd', copy: '!tickerspd 120', title: 'Скорость прокрутки, пикселей в секунду (20–600)' },
  { cmd: '!tickerint', copy: '!tickerint 60', title: 'Интервал между плановыми новостями, сек (5–600)' },
  { cmd: '!tickermsg', copy: '!tickermsg Заказывайте треки!', title: 'Заменить всю ленту одной строкой' },
  { cmd: '!tickeradd', copy: '!tickeradd Новая строка', title: 'Добавить строку в конец ленты' },
  { cmd: '!tickerforce', copy: '!tickerforce Срочная новость!', title: 'Срочная новость поверх очереди' }
];

export const PRESETS = [
  { id: 'music', label: 'Музыка', msg: "<span class='t-highlight'>МУЗЫКА</span> Заказывайте треки: !play ссылка", badge: 'МУЗЫКА', color: '#ff007f' },
  { id: 'goal', label: 'Цель', msg: "<span class='t-highlight'>ЦЕЛЬ</span> До 200 фолловеров осталось совсем чуть-чуть!", badge: 'ЦЕЛЬ', color: '#00ff66' },
  { id: 'social', label: 'Соцсети', msg: "<span class='t-highlight'>СОЦСЕТИ</span> Telegram и TikTok — ссылки под стримом", badge: 'СОЦСЕТИ', color: '#00e5ff' },
  { id: 'raid', label: 'Рейд', msg: "<span class='t-highlight'>РЕЙД</span> Спасибо за рейд! Обнимаем каждого", badge: 'РЕЙД', color: '#f59e0b' },
  { id: 'rules', label: 'Правила', msg: "<span class='t-highlight'>ПРАВИЛА</span> Без спама и оскорблений — за нарушения таймаут", badge: 'ПРАВИЛА', color: '#ff0050' }
];

export const LAB_BADGES = ['АЛЕРТ', 'ИНФО', 'МУЗЫКА', 'ЦЕЛЬ', 'СОЦСЕТИ', 'ЧАТ'];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }

export function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

export function tickerOf(state) { return state.config.widgets.ticker || {}; }
export function tickerActive(c) { return c.isActive === undefined ? true : isTrue(c.isActive); }
export function parseMessages(str) { return String(str ?? '').split(/\r?\n/).map(m => m.trim()).filter(Boolean); }

export function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'")
    .trim();
}

export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}

export function paintRange(input) {
  if (!input) return;
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}