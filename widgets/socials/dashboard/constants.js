// widgets/socials/dashboard/constants.js
/* ФАЙЛ: widgets/socials/dashboard/constants.js — v5
* Общие данные дашборда ротатора.
*
* Шапка — набор «Карточки активности»: Команды, Обновить, Сброс, тумблер «ВКЛ.».
* Стенд — чистое превью без HUD-чипов и без полосы «сейчас» под ним.
* Адресат тестовых действий убран: «плей» и «Следующая» всегда идут и в превью,
* и в OBS — превью при этом следует за OBS (widgets/socials/script.js v4).
*/
import { icons } from '../../../js/utils/icons.js';
import { SOCIALS_COMMANDS } from '../../../data/chatCommands.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const COMMANDS = SOCIALS_COMMANDS;

export const LIVE_TTL = 15000;
export const TICK_MS = 1000;
export const INT_MIN = 3;
export const INT_MAX = 600;
export const INT_RANGE_MAX = 120;

export const CSS_VERSION = 'v7';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
  { id: 'sd-css-base', href: `widgets/socials/dashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'sd-css-stage', href: `widgets/socials/dashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'sd-css-panels', href: `widgets/socials/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const HEADER_CFG = {
  id: 'socials',
  title: 'Ротатор соцсетей',
  icon: 'globe',
  commands: COMMANDS,
  reset: true,
  resetTitle: 'Сбросить ротатор к настройкам по умолчанию',
  resetToast: 'Сброс ротатора — подтвердите повторным нажатием. Список вернётся к Telegram, TikTok и ВКонтакте.',
  master: {
    key: 'isActive',
    label: 'ВКЛ.',
    default: true,
    title: 'Мастер-выключатель: показывать ротатор на стриме',
    toastOn: 'Ротатор показан на стриме.',
    toastOff: 'Ротатор скрыт со стрима.'
  }
};

export const STAGE_CFG = {
  id: 'socials',
  title: 'Ротатор соцсетей',
  mode: 'widget',
  src: 'widgets/socials/index.html',
  width: 400,
  height: 120,
  fit: 0.88,
  ratio: '10 / 3',
  maxHeight: 270,
  minHeight: 170,
  requestAction: 'SOCIALS_REQUEST_STATE',
  off: {
    title: 'Ротатор скрыт',
    sub: 'Виджет работает, но не показывается на стриме.',
    showLabel: 'Показать на экране'
  }
};

export function socialsOf(state) { return state.config.widgets.socials || {}; }

export function setText(id, value) {
  const el = document.getElementById(id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}

export function paintRange(input) {
  if (!input) return;
  const min = Number(input.min || INT_MIN);
  const max = Number(input.max || INT_RANGE_MAX);
  const val = Number(input.value);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}