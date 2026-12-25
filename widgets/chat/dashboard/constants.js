// ФАЙЛ: widgets/chat/dashboard/constants.js
/* ФАЙЛ: widgets/chat/dashboard/constants.js — v11
*
* НОВОЕ В v11:
*   Пресеты лаборатории с ссылками (YouTube, YouTube+текст, обычный сайт) —
*   карточку можно проверить одним кликом, не набирая адрес руками.
*   unitFor знает про linkPreviewMax (штуки, не пиксели).
*   CSS_VERSION поднят: region вложений и стили карточек должны доехать
*   до уже открытого дашборда, а не остаться в кэше <head>.
*/
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const LIVE_TTL = 14000;
export const WIDGET_W = 540;
export const WIDGET_H = 1040;

export const COLORS = ['#ff4d85', '#00e5ff', '#00ff66', '#ff8c00', '#9146ff', '#ffd166', '#ff0050', '#24a1de'];
export const EMOTE_CHIPS = ['Kappa', 'LUL', 'Keepo', 'Kreygasm', 'BibleThump', 'WutFace', 'HeyGuys', 'SeemGood'];

export const PRESETS = [
{ id: 'plain', label: 'Обычное', data: { user: 'zloy_kot', color: '#00e5ff', text: 'привет, го катку' } },
{ id: 'emotes', label: 'Смайлы', data: { user: 'emote_lord', color: '#ff8c00', text: 'Kappa LUL это было легендарно Kreygasm' } },
{ id: 'reply', label: 'Ответ', data: { user: 'ksusha__sher', color: '#ff4d85', text: 'да, сегодня до победы', reply: { user: 'zloy_kot', color: '#00e5ff', text: 'го катку сегодня?' } } },
{ id: 'first', label: 'Первое', data: { user: 'new_viewer', color: '#7cff6b', text: 'впервые на стриме, всем привет!', first: true } },
{ id: 'highlight', label: 'Хайлайт', data: { user: 'big_fan', color: '#ffd166', text: 'лучший стрим за месяц, спасибо тебе!', highlighted: true } },
{ id: 'mod', label: 'Модератор', data: { user: 'mod_helper', color: '#00ad03', text: 'напоминаю про правила в описании', badges: { mod: true } } },
{ id: 'sub', label: 'Саб', data: { user: 'loyal_sub', color: '#9146ff', text: '12 месяцев с тобой Keepo', badges: { subscriber: true, founder: true } } },
{ id: 'long', label: 'Лонгрид', data: { user: 'story_teller', color: '#ff6b9d', text: 'я вчера играл до четырёх утра и потом не мог уснуть, прокручивал в голове тот клатч на миде, где ты вытащила один в три. Пересматривал клип раз десять подряд, это было невероятно.' } },
{ id: 'command', label: 'Команда', data: { user: 'music_fan', color: '#c0c0c8', text: '!play https://youtu.be/dQw4w9WgXcQ' } },
{ id: 'photo', label: 'Фото', data: { user: 'BAGERcaa', color: '#ff0050', text: 'https://img.hishi.icu/post/niqPWkJ6QOu2FgNTQmllpQ', badges: { mod: true } } },
{ id: 'photoText', label: 'Фото+текст', data: { user: 'BAGERcaa', color: '#ff0050', text: 'смотрите что нашёл https://img.hishi.icu/post/niqPWkJ6QOu2FgNTQmllpQ', badges: { mod: true } } },
{ id: 'linkVideo', label: 'Ссылка YT', data: { user: 'clip_hunter', color: '#ff0000', text: 'https://youtu.be/dQw4w9WgXcQ' } },
{ id: 'linkText', label: 'Ссылка+текст', data: { user: 'clip_hunter', color: '#ff0000', text: 'вот тот самый момент, пересмотри https://youtu.be/dQw4w9WgXcQ Kappa', badges: { mod: true } } },
{ id: 'linkSite', label: 'Ссылка сайт', data: { user: 'news_bot_fan', color: '#00e5ff', text: 'гляньте статью https://ru.wikipedia.org/wiki/Twitch' } }
];

export const STORM = [
{ user: 'fast_one', color: '#00e5ff', text: 'первый нах Kappa' },
{ user: 'night_fox', color: '#ff8c00', text: 'ахахах что это было LUL' },
{ user: 'slowpoke', color: '#00ff66', text: 'я только зашёл, что пропустил?' },
{ user: 'emote_god', color: '#9146ff', text: 'Kreygasm Kreygasm Kreygasm' },
{ user: 'kind_soul', color: '#ffd166', text: 'лучший стрим, спасибо за вечер', highlighted: true },
{ user: 'new_face', color: '#7cff6b', text: 'всем привет, я новенький', first: true },
{ user: 'mod_helper', color: '#00ad03', text: 'правила в описании, не спамим', badges: { mod: true } },
{ user: 'loyal_sub', color: '#e005b9', text: '12 месяцев вместе Keepo', badges: { subscriber: true } }
];

export const COMMANDS = [
{ cmd: '!chat', copy: '!chat on', title: 'Показать / скрыть чат: on, off' },
{ cmd: '!chatskin', copy: '!chatskin neon', title: 'Базовый скин бабла для всех сообщений' },
{ cmd: '!chatcustom', copy: '!chatcustom off', title: 'Кастомные баблы целиком: on, off (без аргумента — переключить). Алиас !chatbubbles' },
{ cmd: '!chatcustom <ник>', copy: '!chatcustom bagercaa off', title: 'Точечно: бабл конкретного зрителя on / off. Системный бабл сам не вернётся' },
{ cmd: '!chatcustom <ник> reset', copy: '!chatcustom bagercaa reset', title: 'Снять перекрытие и вернуть системный бабл зрителя' },
{ cmd: '!chatlife', copy: '!chatlife 30', title: 'Время жизни сообщения (0 — всегда)' },
{ cmd: '!chatmax', copy: '!chatmax 8', title: 'Максимум сообщений в кадре' },
{ cmd: '!chatsz', copy: '!chatsz 26', title: 'Размер текста сообщения (14–40)' },
{ cmd: '!chatnick', copy: '!chatnick 21', title: 'Размер ника (12–32), аватар тянется за ним' },
{ cmd: '!chatbg', copy: '!chatbg ffffff', title: 'Цвет фона бабла' },
{ cmd: '!chatop', copy: '!chatop 90', title: 'Плотность фона, %' },
{ cmd: '!chatc', copy: '!chatc 2c2c2e', title: 'Цвет текста' },
{ cmd: '!chatpause', copy: '!chatpause on', title: 'Пауза потока' },
{ cmd: '!chatclear', copy: '!chatclear', title: 'Очистить чат на экране' }
];

export const HEADER_CFG = {
id: 'chat',
title: 'Чат Twitch',
icon: 'twitch',
commands: COMMANDS,
reset: true,
resetTitle: 'Сбросить чат к настройкам по умолчанию',
resetToast: 'Сброс чата — подтвердите повторным нажатием. Вернутся настройки оформления и фильтров; системные баблы останутся у своих ников.',
master: {
key: 'isActive',
label: 'ЧАТ ВКЛ.',
default: true,
title: 'Мастер-выключатель: показывать чат на стриме',
toastOn: 'Чат показан на стриме.',
toastOff: 'Чат скрыт со стрима.'
}
};

export const STAGE_CFG = {
id: 'chat',
title: 'Чат Twitch',
mode: 'widget',
src: 'widgets/chat/index.html',
width: WIDGET_W,
height: WIDGET_H,
fit: 0.97,
ratio: '16 / 9',
maxHeight: 460,
minHeight: 240,
requestAction: 'CHAT_REQUEST_STATE',
off: {
title: 'Чат скрыт',
sub: 'Сообщения обрабатываются, но на стриме чат не показывается.',
showLabel: 'Показать на экране'
}
};

export const CSS_VERSION = 'v11';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
{ id: 'cd-css-base', href: `widgets/chat/dashboard/styles/base.css?${CSS_VERSION}` },
{ id: 'cd-css-stage', href: `widgets/chat/dashboard/styles/stage.css?${CSS_VERSION}` },
{ id: 'cd-css-panels', href: `widgets/chat/dashboard/styles/panels.css?${CSS_VERSION}` },
{ id: 'cd-css-inspector', href: `widgets/chat/dashboard/styles/inspector.css?${CSS_VERSION}` },
{ id: 'cd-css-bubble', href: `widgets/chat/bubble.css?${CSS_VERSION}` }
];

export function unitFor(k) {
if (['bgOpacity', 'shadow', 'emoteScale', 'lineHeight', 'avatarScale'].includes(k)) return '%';
if (k === 'messageLife') return 'с';
if (k === 'maxMessages' || k === 'linkPreviewMax') return '';
return 'px';
}

export function setText(id, v) {
const el = document.getElementById(id);
const next = String(v);
if (el && el.textContent !== next) el.textContent = next;
}

export function val(id, fb = '') { const el = document.getElementById(id); return el ? el.value : fb; }
export function checked(id) { const el = document.getElementById(id); return Boolean(el && el.checked); }