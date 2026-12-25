// ФАЙЛ: widgets/ticker/dashboard/constants.js
/* ФАЙЛ: widgets/ticker/dashboard/constants.js — v3
*
* Общие данные дашборда бегущей строки.
*
* НОВОЕ В v3:
*   STANDARD_FEED — все новости пака одной строкой на новость. Кнопка
*   «Стандартная лента» добавляет недостающие, манифест берёт его дефолтом.
*   splitMessage / joinMessage — мост «ТЕГ + ТЕКСТ» ↔ строка конфига.
*   В интерфейсе больше нет HTML: тег и текст редактируются раздельно,
*   а сборка <span class='t-highlight'>…</span> происходит здесь.
*   SPEED_* / INT_* / paintRange удалены — ритм задаётся паком.
*/
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const LIVE_TTL = 14000;
export const WIDGET_W = 860;
export const WIDGET_H = 120;

export const TAG_MAX = 14;
export const TEXT_MAX = 180;

export const CSS_VERSION = 'v3';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'tk-css-base', href: `widgets/ticker/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'tk-css-stage', href: `widgets/ticker/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'tk-css-panels', href: `widgets/ticker/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const COMMANDS = [
  { cmd: '!ticker', copy: '!ticker on', title: 'Показать / скрыть строку: on, off (без аргумента — переключить)' },
  { cmd: '!tickerspd', copy: '!tickerspd 120', title: 'Скорость прокрутки, пикселей в секунду (20–600). Темп задаётся паком или этой командой' },
  { cmd: '!tickerint', copy: '!tickerint 60', title: 'Интервал между плановыми новостями, сек (5–600). Задаётся паком или этой командой' },
  { cmd: '!tickermsg', copy: '!tickermsg Заказывайте треки!', title: 'Заменить всю ленту одной строкой' },
  { cmd: '!tickeradd', copy: '!tickeradd Новая строка', title: 'Добавить строку в конец ленты' },
  { cmd: '!tickerforce', copy: '!tickerforce Срочная новость!', title: 'Срочная новость поверх очереди' }
];

export const HEADER_CFG = {
  id: 'ticker',
  title: 'Бегущая строка',
  icon: 'queue',
  commands: COMMANDS,
  reset: true,
  resetTitle: 'Сбросить строку к настройкам по умолчанию',
  resetToast: 'Сброс строки — подтвердите повторным нажатием. Лента вернётся к стандартному набору новостей пака.',
  master: {
    key: 'isActive',
    label: 'СТРОКА ВКЛ.',
    default: true,
    title: 'Мастер-выключатель: показывать строку на стриме',
    toastOn: 'Строка показана на стриме.',
    toastOff: 'Строка скрыта со стрима.'
  }
};

export const STAGE_CFG = {
  id: 'ticker',
  title: 'Бегущая строка',
  mode: 'widget',
  src: 'widgets/ticker/index.html',
  width: WIDGET_W,
  height: WIDGET_H,
  fit: 0.94,
  ratio: '43 / 6',
  maxHeight: 220,
  minHeight: 140,
  requestAction: 'TICKER_REQUEST_STATE',
  off: {
    title: 'Строка скрыта',
    sub: 'Очередь и расписание сохраняются, но на стриме строка не показывается.',
    showLabel: 'Показать на экране'
  }
};

export const PRESETS = [
  { id: 'music', label: 'Музыка', msg: "<span class='t-highlight'>МУЗЫКА</span> Заказывайте треки: !play ссылка", badge: 'МУЗЫКА', color: '#ff007f' },
  { id: 'goal', label: 'Цель', msg: "<span class='t-highlight'>ЦЕЛЬ</span> До 200 фолловеров осталось совсем чуть-чуть!", badge: 'ЦЕЛЬ', color: '#00ff66' },
  { id: 'social', label: 'Соцсети', msg: "<span class='t-highlight'>СОЦСЕТИ</span> Telegram и TikTok — ссылки под стримом", badge: 'СОЦСЕТИ', color: '#00e5ff' },
  { id: 'raid', label: 'Рейд', msg: "<span class='t-highlight'>РЕЙД</span> Спасибо за рейд! Обнимаем каждого", badge: 'РЕЙД', color: '#f59e0b' },
  { id: 'rules', label: 'Правила', msg: "<span class='t-highlight'>ПРАВИЛА</span> Без спама и оскорблений — за нарушения таймаут", badge: 'ПРАВИЛА', color: '#ff0050' }
];

/** Полный набор новостей пака: пресеты лаборатории + две постоянные строки. */
export const STANDARD_FEED = [
  ...PRESETS.map(p => p.msg),
  "<span class='t-highlight'>ЧАТ</span> Пишите в чат — отвечаю между катками",
  "<span class='t-highlight'>КЛИПЫ</span> Удачный момент? Жмите «Клип» — соберём нарезку"
];

export const LAB_BADGES = ['АЛЕРТ', 'ИНФО', 'МУЗЫКА', 'ЦЕЛЬ', 'СОЦСЕТИ', 'ЧАТ'];

export function isTrue(v) { return v === true || String(v) === 'true'; }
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
export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}

const HL_RE = /^<span\s+class=['"]t-highlight['"]\s*>([\s\S]*?)<\/span>\s*([\s\S]*)$/i;

function plain(raw) {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Строка конфига → { tag, text } для полей ввода. HTML наружу не показывается. */
export function splitMessage(raw) {
  const s = String(raw ?? '').trim();
  const m = s.match(HL_RE);
  if (m) return { tag: plain(m[1]).slice(0, TAG_MAX), text: plain(m[2]).slice(0, TEXT_MAX) };
  return { tag: '', text: plain(s).slice(0, TEXT_MAX) };
}

/** Поля ввода → строка конфига. Единственное место, где собирается разметка. */
export function joinMessage(tag, text) {
  const t = plain(tag).slice(0, TAG_MAX);
  const x = plain(text).slice(0, TEXT_MAX);
  if (!t && !x) return '';
  return t ? `<span class='t-highlight'>${esc(t)}</span> ${esc(x)}` : esc(x);
}