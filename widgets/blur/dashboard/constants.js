// ФАЙЛ: widgets/blur/dashboard/constants.js
/* ФАЙЛ: widgets/blur/dashboard/constants.js — v3 (пресеты цвета удалены)
*
* Общие данные дашборда приватного режима.
* Шапка — набор «Карточки активности»: Команды, Обновить, Сброс, тумблер.
* Стенд — scene-режим кита: мок сцены (CAM / захват / бар) под настоящим виджетом.
* Инвертированная семантика: enabled=true → экран СКРЫТ, off-оверлей «Эфир открыт».
*
* НОВОЕ В v3: PRESETS удалён — цвет задаётся только пикером и кнопкой
* возврата к фирменному. Заглушка поднята выше всех виджетов пака
* (data/pack-manifest.json v4), поэтому накрывает и летящие смайлы.
*/
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const BRAND_ACCENT = '#ff007f';
export const BLUR_DEFAULTS = { enabled: false, title: 'ПРИВАТНЫЙ РЕЖИМ', subtitle: 'Экран временно скрыт', accentColor: BRAND_ACCENT };
export const TITLE_MAX = 48;
export const SUB_MAX = 80;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;

export const CSS_VERSION = 'v3';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'bl-css-base', href: `widgets/blur/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'bl-css-stage', href: `widgets/blur/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'bl-css-panels', href: `widgets/blur/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const COMMANDS = [
  { cmd: '!blur', copy: '!blur on', title: 'Включить / выключить: on, off (без аргумента — переключить). Алиас: !блюр' },
  { cmd: '!blurtitle', copy: '!blurtitle ПРИВАТНЫЙ РЕЖИМ', title: 'Заголовок заглушки (до 48 символов)' },
  { cmd: '!blursub', copy: '!blursub Экран временно скрыт', title: 'Подзаголовок (до 80 символов)' },
  { cmd: '!blurc', copy: '!blurc #ff007f', title: 'Неоновый цвет: hex' }
];

export const HEADER_CFG = {
  id: 'blur',
  title: 'Приватный режим',
  icon: 'lock',
  commands: COMMANDS,
  reset: true,
  resetTitle: 'Сбросить заглушку к настройкам по умолчанию',
  resetToast: 'Сброс заглушки — подтвердите повторным нажатием. Вернутся фирменные тексты и розовый цвет.',
  master: {
    key: 'enabled',
    label: 'ПРИВАТ ВКЛ.',
    default: false,
    title: 'Мастер-выключатель: включён — экран скрыт заглушкой, выключен — эфир открыт',
    toastOn: 'Приватный режим включён — экран скрыт.',
    toastOff: 'Эфир открыт — заглушка убрана.'
  }
};

/* Мок сцены под заглушкой: показывает, что именно накрывает приватный режим. */
const MOCK_HTML = `
<span class="bl-mock-grid"></span>
<span class="bl-mock-cam"><em>CAM</em></span>
<span class="bl-mock-game"><em>ИГРОВОЙ ЗАХВАТ</em></span>
<span class="bl-mock-bar"></span>`;

export const STAGE_CFG = {
  id: 'blur',
  title: 'Приватный режим',
  mode: 'scene',
  src: 'widgets/blur/index.html',
  width: WIDGET_W,
  height: WIDGET_H,
  fit: 0.97,
  ratio: '16 / 9',
  maxHeight: 460,
  minHeight: 240,
  requestAction: 'BLUR_REQUEST_STATE',
  mockHtml: MOCK_HTML,
  off: {
    title: 'Эфир открыт',
    sub: 'Заглушка выключена — сцена видна зрителям. Нажмите, чтобы скрыть экран.',
    showLabel: 'Скрыть экран'
  }
};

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