// ФАЙЛ: widgets/chat/runtime/commands.js
/* ФАЙЛ: widgets/chat/runtime/commands.js — v3 (+ !chatcustom: полный и точечный рубильник)
*
* НОВОЕ В v3:
*   !chatcustom on|off|toggle        — мастер всех кастомных баблов;
*   !chatcustom <ник> on|off|toggle  — точечно для зрителя;
*   !chatcustom <ник> reset          — снять перекрытие (вернуть системный бабл);
*   !chatcustom reset <ник>          — то же, альтернативный порядок слов.
*   Точечное «off» пишет { skin, enabled:false } — системный бабл не вернётся сам.
*   Точечное «on» для системного ника снимает перекрытие, для нового — назначает
*   выбранный в дашборде вид (customSkin).
*   Алиас: !chatbubbles.
*
* СОХРАНЕНО: !chat, !chatskin, !chatlife, !chatmax, !chatsz, !chatnick,
* !chatop, !chatbg, !chatc, !chatpause, !chatclear; пишет только мастер.
*/
import { WidgetCore } from '../../shared/WidgetCore.js';
import { isTrue, CHAT_LIMITS } from '../config.js';
import { isKnownSkin, getSkin } from '../skins.js';
import { systemBubbleFor } from '../custom/registry.js';

const ON = new Set(['on', 'вкл', '1', 'true']);
const OFF = new Set(['off', 'выкл', '0', 'false']);
function mode(arg, current) {
const a = String(arg || '').toLowerCase();
if (ON.has(a)) return true;
if (OFF.has(a)) return false;
return !current;
}
function entrySkin(entry) {
if (typeof entry === 'string') return entry;
if (entry && typeof entry === 'object') return String(entry.skin || '');
return '';
}
function entryOff(entry) {
return entry === false || (entry && typeof entry === 'object' && entry.enabled === false);
}

export function handleChatCommand(cmd, args, app) {
if (!WidgetCore.isMaster) return;
const conf = { ...(WidgetCore.globalConfig?.widgets?.chat || {}) };
const list = Array.isArray(args) ? args : [];
const arg = (list[0] || '').toLowerCase();
let changed = false;

const numCmd = (key) => {
const [min, max] = CHAT_LIMITS[key] || [0, 100];
const n = parseInt(list[0], 10);
if (!isNaN(n)) { conf[key] = Math.max(min, Math.min(max, n)); changed = true; }
};
const colorCmd = (key) => {
let h = String(list[0] || '').trim();
if (!h) return;
if (!h.startsWith('#')) h = '#' + h;
if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) { conf[key] = h; changed = true; }
};

if (cmd === '!chat') {
const cur = conf.isActive === undefined ? true : isTrue(conf.isActive);
conf.isActive = arg === 'on' ? true : (arg === 'off' ? false : !cur);
changed = true;
} else if (cmd === '!chatskin') {
if (isKnownSkin(arg)) { conf.skin = arg; changed = true; }
} else if (cmd === '!chatlife') numCmd('messageLife');
else if (cmd === '!chatmax') numCmd('maxMessages');
else if (cmd === '!chatsz') numCmd('fontSize');
else if (cmd === '!chatnick') numCmd('nickSize');
else if (cmd === '!chatop') numCmd('bgOpacity');
else if (cmd === '!chatbg') colorCmd('bgColor');
else if (cmd === '!chatc') colorCmd('textColor');
else if (cmd === '!chatpause') {
const cur = isTrue(conf.paused);
conf.paused = arg === 'on' ? true : (arg === 'off' ? false : !cur);
changed = true;
} else if (cmd === '!chatclear') { app.clear(false); return; }
else if (cmd === '!chatcustom' || cmd === '!chatbubbles') {
const map = { ...(conf.userSkins || {}) };
const globalWord = !arg || ON.has(arg) || OFF.has(arg) || arg === 'toggle';
if (globalWord) {
const cur = conf.customBubbles === undefined ? true : isTrue(conf.customBubbles);
conf.customBubbles = mode(arg, cur);
changed = true;
console.log(`[Chat] !chatcustom → кастомные баблы ${conf.customBubbles ? 'ВКЛ' : 'ВЫКЛ'}`);
} else {
const resetFirst = arg === 'reset';
const nick = String(resetFirst ? (list[1] || '') : arg).trim().toLowerCase();
const action = String(resetFirst ? 'reset' : (list[1] || '')).toLowerCase();
if (!/^[a-z0-9_а-яё.-]{2,28}$/i.test(nick)) {
console.warn(`[Chat] !chatcustom: некорректный ник «${nick}»`);
return;
}
if (action === 'reset') {
if (map[nick] === undefined) {
console.log(`[Chat] !chatcustom ${nick} reset — перекрытия нет`);
return;
}
delete map[nick];
conf.userSkins = map;
changed = true;
console.log(`[Chat] !chatcustom ${nick} reset → системный бабл возвращён`);
} else {
const entry = map[nick];
const sys = systemBubbleFor(nick);
const skin = getSkin(entrySkin(entry) || sys || conf.customSkin || 'hollow').id;
const cur = entry === undefined ? true : !entryOff(entry);
const next = mode(action, cur);
if (next) {
if (sys) delete map[nick];
else map[nick] = skin;
} else {
map[nick] = { skin, enabled: false };
}
conf.userSkins = map;
changed = true;
console.log(`[Chat] !chatcustom ${nick} → бабл ${next ? 'ВКЛ' : 'ВЫКЛ'} (${getSkin(skin).title})`);
}
}
}

if (changed) {
WidgetCore.updateWidgetConfig('chat', conf);
console.log(`[Chat] ${cmd} применена`);
}
}