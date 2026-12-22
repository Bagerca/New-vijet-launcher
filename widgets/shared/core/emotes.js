// ФАЙЛ: widgets/shared/core/emotes.js
/* ФАЙЛ: widgets/shared/core/emotes.js — v1
* ДОМЕН СМАЙЛОВ. Словарь 7TV/BTTV/FFZ + парсинг сообщений чата.
*
* Основной путь — один запрос к серверному хабу (/api/emotes), который уже
* собрал смайлы для всех виджетов. Прямой опрос провайдеров — только fallback
* для автономного file://. Кэш в localStorage с TTL.
*
* Зависимостей от других доменов нет: только env и ctx.widgetId для логов.
*/
import { EMOTE_CACHE_TTL, IS_LOCAL_FILE, HOST, fetchJsonSafe } from './env.js';

export function createEmotes(ctx) {
const state = {
map: new Map(),
loading: null
};

function readCache(cacheKey) {
try {
const raw = localStorage.getItem(cacheKey);
if (!raw) return null;
const parsed = JSON.parse(raw);
if (!parsed || !Array.isArray(parsed.emotes)) return null;
if (Date.now() - Number(parsed.ts || 0) > EMOTE_CACHE_TTL) return null;
return new Map(parsed.emotes);
} catch (e) { return null; }
}

/** Основной путь: один запрос к серверу. */
async function fetchServer(channelLogin) {
const data = await fetchJsonSafe(`http://${HOST}/api/emotes?channel=${encodeURIComponent(channelLogin)}`);
if (!data || !data.ok || !Array.isArray(data.emotes) || data.emotes.length === 0) return null;
console.log(`[WidgetCore:${ctx.widgetId}] Смайлы с сервера: ${data.count}${data.stale ? ' (кэш)' : ''}`);
return new Map(data.emotes);
}

/** Fallback для автономного file:// — прямо к провайдерам. */
async function fetchDirect(channelLogin) {
const ivr = await fetchJsonSafe(`https://api.ivr.fi/v2/twitch/user?login=${channelLogin}`);
const twitchId = Array.isArray(ivr) && ivr[0] ? ivr[0].id : null;
if (!twitchId) return null;
const map = new Map();
const add = (name, url) => { if (name && url && !map.has(name)) map.set(name, url); };
const jobs = await Promise.allSettled([
fetchJsonSafe('https://7tv.io/v3/emote-sets/global'),
fetchJsonSafe(`https://7tv.io/v3/users/twitch/${twitchId}`),
fetchJsonSafe('https://api.betterttv.net/3/cached/emotes/global'),
fetchJsonSafe(`https://api.betterttv.net/3/cached/users/twitch/${twitchId}`),
fetchJsonSafe('https://api.frankerfacez.com/v1/set/global'),
fetchJsonSafe(`https://api.frankerfacez.com/v1/room/id/${twitchId}`)
]);
const val = (i) => (jobs[i].status === 'fulfilled' ? jobs[i].value : null);
const g7 = val(0);
if (g7 && Array.isArray(g7.emotes)) g7.emotes.forEach(e => add(e.name, `https://cdn.7tv.app/emote/${e.id}/2x.webp`));
const c7 = val(1);
if (c7 && c7.emote_set && Array.isArray(c7.emote_set.emotes)) c7.emote_set.emotes.forEach(e => add(e.name, `https://cdn.7tv.app/emote/${e.id}/2x.webp`));
const gb = val(2);
if (Array.isArray(gb)) gb.forEach(e => add(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`));
const cb = val(3);
if (cb) {
(cb.channelEmotes || []).forEach(e => add(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`));
(cb.sharedEmotes || []).forEach(e => add(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`));
}
[val(4), val(5)].forEach(d => {
if (d && d.sets) Object.values(d.sets).forEach(s => (s.emoticons || []).forEach(e => add(e.name, e.urls && (e.urls['2'] || e.urls['1']))));
});
return map.size ? map : null;
}

async function load(channelLogin, force = false) {
const cacheKey = `uso_emotes_cache_${channelLogin}`;
if (state.loading === channelLogin) return;
if (!force) {
const cached = readCache(cacheKey);
if (cached) { state.map = cached; return; }
}
state.loading = channelLogin;
try {
let map = null;
if (!IS_LOCAL_FILE) map = await fetchServer(channelLogin);
if (!map) map = await fetchDirect(channelLogin);
if (map && map.size) {
state.map = map;
try {
localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), emotes: Array.from(map.entries()) }));
} catch (e) { /* переполнение — не критично */ }
console.log(`[WidgetCore:${ctx.widgetId}] Смайлов в словаре: ${map.size}`);
} else {
console.warn(`[WidgetCore:${ctx.widgetId}] Смайлы не загружены — чат покажет нативные Twitch`);
}
} catch (e) {
console.warn(`[WidgetCore:${ctx.widgetId}] Загрузка смайлов упала:`, e && e.message);
} finally {
state.loading = null;
}
}

/* ------------------------------------------------------------- парсинг */
function parseMessageToHTML(text, twitchEmotes) {
const tokens = [];
const nativePositions = [];
if (twitchEmotes) {
Object.entries(twitchEmotes).forEach(([id, positions]) => {
positions.forEach(pos => {
const [start, end] = pos.split('-').map(Number);
nativePositions.push({ start, end, id });
});
});
}
nativePositions.sort((a, b) => a.start - b.start);
let currentIndex = 0;
const processTextFor3rdParty = (textPart) => {
textPart.split(/(\s+)/).forEach(part => {
if (part.trim() === '') tokens.push({ type: 'text', content: part });
else if (state.map.has(part)) tokens.push({ type: 'emote', url: state.map.get(part), alt: part });
else tokens.push({ type: 'text', content: part });
});
};
nativePositions.forEach(({ start, end, id }) => {
if (start > currentIndex) processTextFor3rdParty(text.substring(currentIndex, start));
tokens.push({ type: 'emote', url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`, alt: text.substring(start, end + 1) });
currentIndex = end + 1;
});
if (currentIndex < text.length) processTextFor3rdParty(text.substring(currentIndex));
const escapeHtml = (str) => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
return tokens.map(t => t.type === 'emote'
? `<img class="chat-emote" src="${t.url}" alt="${t.alt}">`
: escapeHtml(t.content)).join('');
}

function getEmotesFromMessage(text, twitchEmotes) {
const result = [];
if (twitchEmotes) {
Object.entries(twitchEmotes).forEach(([id, positions]) => {
result.push({ url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/3.0`, count: positions.length });
});
}
const counts = {};
String(text || '').split(/\s+/).forEach(w => {
if (state.map.has(w)) counts[w] = (counts[w] || 0) + 1;
});
Object.entries(counts).forEach(([name, count]) => result.push({ url: state.map.get(name), count }));
return result;
}

return {
get map() { return state.map; },
load, parseMessageToHTML, getEmotesFromMessage
};
}