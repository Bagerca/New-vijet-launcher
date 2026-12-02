/* ФАЙЛ: widgets/media/dashboard/constants.js — v8 (команды !media: ID, название, ссылка; требование модератора) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const LIVE_TTL = 14000;
export const CSS_VERSION = 'v7';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
{ id: 'md-css-base', href: `widgets/media/dashboard/styles/base.css?v4` },
{ id: 'md-css-panels', href: `widgets/media/dashboard/styles/panels.css?${CSS_VERSION}` },
{ id: 'md-css-editor', href: `widgets/media/dashboard/styles/editor.css?v1` }
];

export const COMMANDS = [
{ cmd: '!media', copy: '!media', title: 'Вкл/выкл карточку по очереди. Алиас: !media toggle. Пишет модератор или стример' },
{ cmd: '!media on', copy: '!media on', title: 'Показать карточку с последним выбранным медиа. Алиас: !media show' },
{ cmd: '!media off', copy: '!media off', title: 'Скрыть карточку со стрима. Алиас: !media hide' },
{ cmd: '!media <id>', copy: '!media cs2', title: 'Показать медиа по ID: cs2, atomic, mc… и свои карточки. ID подписан на карточках' },
{ cmd: '!media <название>', copy: '!media Atomic Heart', title: 'Показать по точному названию из библиотеки — регистр не важен, пробелы можно' },
{ cmd: '!media <ссылка>', copy: '!media https://youtu.be/jNQXAC9IVRw', title: 'Реакция на видео: ссылка YouTube или ID из 11 символов. Перекрывает библиотеку' }
];

export const HEADER_CFG = {
id: 'media', title: 'Карточка активности', icon: 'eye', commands: COMMANDS, reset: true,
master: { key: 'isActive', label: 'ВКЛ.', default: false, title: 'Мастер-выключатель: показывать карточку на стриме', toastOn: 'Карточка показана на стриме.', toastOff: 'Карточка скрыта со стрима.' }
};

export const STAGE_CFG = {
id: 'media', title: 'Карточка активности', mode: 'widget', src: 'widgets/media/index.html',
width: 520, height: 220, fit: 0.92, ratio: '26 / 11', maxHeight: 360, minHeight: 220,
requestAction: 'MEDIA_REQUEST_STATE',
off: { title: 'Карточка скрыта', sub: 'Виджет работает, но не показывается на стриме.', showLabel: 'Показать на экране' }
};

export const CUSTOM_MAX = 30;
export const TITLE_MAX = 60;
export const META_MAX = 24;
export const ID_RE = /^[a-z0-9][a-z0-9_-]{1,24}$/;
export const COVER_MAX_BYTES = 90 * 1024;
export const ARM_MS = 3000;

const TRANSLIT = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
export function slugify(raw) {
const s = String(raw || '').toLowerCase();
let out = '';
for (const ch of s) out += TRANSLIT[ch] !== undefined ? TRANSLIT[ch] : ch;
return out.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 25);
}

export function mediaOf(state) { return state.config.widgets.media || {}; }
export function customOf(state) { const c = mediaOf(state).custom; return Array.isArray(c) ? c : []; }
export function mediaActive(c) { return c.isActive === true || String(c.isActive) === 'true'; }
export function setText(id, value) {
const el = document.getElementById(id);
const next = String(value);
if (el && el.textContent !== next) el.textContent = next;
}