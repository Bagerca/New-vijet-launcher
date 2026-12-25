// ФАЙЛ: widgets/emotes/dashboard/constants.js
/* ФАЙЛ: widgets/emotes/dashboard/constants.js — v5 (режимы: + vortex/snake/blackhole/auto)
*
* Общие данные дашборда «Летящие смайлы».
* Шапка — набор «Карточки активности»; стенд — чистое превью без HUD.
* MODES — единый реестр режимов для карточек левой панели; рантайм виджета
* (widgets/emotes/script.js) и манифест держат тот же набор значений.
*/
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const EMOTES_DEFAULTS = { enabled: true, mode: 'bubble', maxEmotes: 20 };
export const LIMITS = { maxEmotes: [1, 40] };

export const MODES = [
  { id: 'bubble', label: 'Пузыри', hint: 'Плавное всплытие; часть лопается по пути' },
  { id: 'fountain', label: 'Фонтан', hint: 'Взрыв из жерла, глубина и приземление' },
  { id: 'vortex', label: 'Вихрь', hint: 'Закручивает в торнадо и выбрасывает сверху' },
  { id: 'snake', label: 'Змейка', hint: 'Паровозик по волне через весь экран' },
  { id: 'blackhole', label: 'Чёрная дыра', hint: 'Стягивает с краёв к центру и схлопывает' },
  { id: 'auto', label: 'Авто-микс', hint: 'Каждый залп — случайный режим' }
];

export const LIVE_TTL = 14000;
export const WIDGET_W = 1920;
export const WIDGET_H = 1080;

export const CSS_VERSION = 'v3';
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
  { cmd: '!emotesmode', copy: '!emotesmode vortex', title: 'Режим: bubble, fountain, vortex, snake, blackhole, auto' },
  { cmd: '!emotesmax', copy: '!emotesmax 20', title: 'Максимум смайлов за одно сообщение (1–40)' },
  { cmd: '!emotesclear', copy: '!emotesclear', title: 'Убрать все смайлы с экрана' }
];

export const HEADER_CFG = {
  id: 'emotes',
  title: 'Летящие смайлы',
  icon: 'flask',
  commands: COMMANDS,
  reset: true,
  resetTitle: 'Сбросить смайлы к настройкам по умолчанию',
  resetToast: 'Сброс смайлов — подтвердите повторным нажатием. Вернутся режим «Пузыри», лимит 20 и фирменное оформление.',
  master: {
    key: 'enabled',
    label: 'СМАЙЛЫ ВКЛ.',
    default: true,
    title: 'Мастер-выключатель: выключенные смайлы не спавнятся',
    toastOn: 'Смайлы снова на экране.',
    toastOff: 'Смайлы выключены — на стриме ничего не летает.'
  }
};

export const STAGE_CFG = {
  id: 'emotes',
  title: 'Летящие смайлы',
  mode: 'widget',
  src: 'widgets/emotes/index.html',
  width: WIDGET_W,
  height: WIDGET_H,
  fit: 0.97,
  ratio: '16 / 9',
  maxHeight: 460,
  minHeight: 240,
  requestAction: 'EMOTES_REQUEST_STATE',
  off: {
    title: 'Смайлы выключены',
    sub: 'Сообщения со смайлами обрабатываются, но на стриме ничего не летает.',
    showLabel: 'Показать на экране'
  }
};

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
export function emotesOf(state) { return state.config.widgets.emotes || {}; }
export function emotesEnabled(c) { return c.enabled === undefined ? EMOTES_DEFAULTS.enabled : isTrue(c.enabled); }
export function modeOf(c) {
  const m = String(c.mode || '');
  if (m === 'auto' || MODES.some(x => x.id === m)) return m;
  return 'bubble';
}
export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}