// ФАЙЛ: widgets/shared/core/tmi.js
/* ФАЙЛ: widgets/shared/core/tmi.js — v1
* TWITCH-ДОМЕН: выборы мастера, TMI-клиент, события канала, follow-watcher.
*
* Состав:
*   • leader election через heartbeat в localStorage (мастер один на origin);
*   • TMI-клиент: сообщения, команды модераторов, события подписок/рейдов/битов;
*   • BroadcastChannel-шина для слейвов (MSG / CMD / EVENT / SYNC_STATE);
*   • релей CHAT_COMMAND на сервер и диспетчеризация входящих команд;
*   • follow-watcher через общий хаб (/api/twitch-user) с фолбэком на ivr.fi.
*
* Отправка кадров наружу — только через ctx.hooks.sendRaw (шина).
*/
import {
INSTANCE_ID, IS_LOCAL_FILE, IS_PREVIEW, HOST,
ELECTION_MS, FOLLOW_POLL_MS, fetchJsonSafe
} from './env.js';

export function createTmi(ctx) {
const state = {
isMaster: false,
client: null,
currentChannel: null,
bus: null,
electionInterval: null,
followTimer: null,
eventsBound: false
};

/* ------------------------------------------------- BroadcastChannel-шина */
function ensureBus() {
if (state.bus) return;
try {
state.bus = new BroadcastChannel('stream_pack_tmi_bus');
state.bus.onmessage = (e) => {
const d = e.data || {};
if (d.type === 'EVENT') {
try { const cb = ctx.callbacks.onTwitchEvent; if (cb) cb(d.kind, d.payload); }
catch (err) { console.error('[WidgetCore] EVENT:', err); }
return;
}
if (state.isMaster) return;
if (d.type === 'MSG') {
const cb = ctx.callbacks.onTwitchMessage;
if (cb) cb(d.tags, d.message);
} else if (d.type === 'CMD') {
const meta = {
cmdId: d.cmdId || null,
user: d.user || (d.tags && (d.tags['display-name'] || d.tags.username)) || 'модератор',
via: 'bus'
};
const cb = ctx.callbacks.onTwitchCommand;
if (cb) cb(d.cmd, d.args, d.tags, d.message, meta);
} else if (d.type === 'SYNC_STATE') {
const cb = ctx.callbacks.onWidgetAction;
if (cb) cb('SYNC_STATE', d.payload);
}
};
} catch (e) { console.warn('[WidgetCore] BroadcastChannel недоступен:', e.message); }
}

function broadcastState(payload) {
if (state.isMaster && state.bus) {
try { state.bus.postMessage({ type: 'SYNC_STATE', payload }); } catch (e) { /* ignore */ }
}
}

/* ------------------------------------------------------- выборы мастера */
function checkMaster() {
const now = Date.now();
// Heartbeat «в OBS есть живой виджет» пишет мастер или страница с протухшим сигналом.
if (!IS_PREVIEW) {
let obsHb = 0;
try { obsHb = parseInt(localStorage.getItem('TMI_OBS_HEARTBEAT') || '0', 10) || 0; } catch (e) { /* ignore */ }
if (state.isMaster || now - obsHb > 3000) {
try { localStorage.setItem('TMI_OBS_HEARTBEAT', String(now)); } catch (e) { /* ignore */ }
}
}
if (IS_PREVIEW) {
let obsHb = 0;
try { obsHb = parseInt(localStorage.getItem('TMI_OBS_HEARTBEAT') || '0', 10) || 0; } catch (e) { /* ignore */ }
if (now - obsHb < 4000) {
if (state.isMaster) {
state.isMaster = false;
if (state.client) { try { state.client.disconnect(); } catch (e) { /* ignore */ } }
const cb = ctx.callbacks.onMasterStatusChange;
if (cb) cb(false);
}
return;
}
}
let lastHb = 0;
try { lastHb = parseInt(localStorage.getItem('TMI_HEARTBEAT') || '0', 10) || 0; } catch (e) { /* ignore */ }
if (state.isMaster) {
try { localStorage.setItem('TMI_HEARTBEAT', String(now)); } catch (e) { /* ignore */ }
return;
}
if (now - lastHb > 4000) {
state.isMaster = true;
try {
localStorage.setItem('TMI_MASTER_ID', INSTANCE_ID);
localStorage.setItem('TMI_HEARTBEAT', String(now));
} catch (e) { /* ignore */ }
console.log(`[WidgetCore:${ctx.widgetId}] Стал мастером (${ctx.source})`);
const cb = ctx.callbacks.onMasterStatusChange;
if (cb) cb(true);
connectTMI();
}
}

/* --------------------------------------------------------- TMI-клиент */
async function connectTMI() {
if (state.client) { try { await state.client.disconnect(); } catch (e) { /* ignore */ } }
state.eventsBound = false;
state.client = new tmi.Client({ channels: [state.currentChannel] });
state.client.on('message', (chan, tags, message) => {
const onMsg = ctx.callbacks.onTwitchMessage;
if (onMsg) onMsg(tags, message);
if (state.bus) { try { state.bus.postMessage({ type: 'MSG', tags, message }); } catch (e) { /* ignore */ } }
const isMod = tags.mod || (tags.badges && tags.badges.broadcaster === '1') || tags.username === state.currentChannel;
const t = String(message || '').trim();
if (isMod && t.startsWith('!')) {
const parts = t.split(' ');
const cmd = parts[0].toLowerCase();
const args = parts.slice(1);
const meta = {
cmdId: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
user: tags['display-name'] || tags.username || 'модератор',
via: 'tmi'
};
const onCmd = ctx.callbacks.onTwitchCommand;
if (onCmd) onCmd(cmd, args, tags, message, meta);
if (state.bus) {
try { state.bus.postMessage({ type: 'CMD', cmd, args, tags, message, cmdId: meta.cmdId, user: meta.user }); }
catch (e) { /* ignore */ }
}
relay(cmd, args, tags, message, meta);
}
});
bindEvents();
try {
await state.client.connect();
console.log(`[WidgetCore:${ctx.widgetId}] TMI подключён к #${state.currentChannel}`);
} catch (e) {
console.warn('[WidgetCore] TMI не подключился:', e && e.message);
}
}

function bindEvents() {
if (state.eventsBound || !state.client) return;
state.eventsBound = true;
const nameOf = (tags, fb) => (tags && (tags['display-name'] || tags.login || tags.username)) || fb || 'Зритель';
try {
state.client.on('subscription', (ch, username, method, message, tags) => {
emitEvent('sub', { user: nameOf(tags, username), message: String(message || ''), value: 0 });
});
state.client.on('resub', (ch, username, months, message, tags) => {
emitEvent('resub', { user: nameOf(tags, username), message: String(message || ''), value: parseInt(months, 10) || 1 });
});
state.client.on('subgift', (ch, username, streak, recipient, methods, tags) => {
emitEvent('gift', { user: nameOf(tags, username), message: recipient ? `для ${recipient}` : '', value: 1 });
});
state.client.on('submysterygift', (ch, username, count, methods, tags) => {
const n = parseInt(count, 10) || 1;
emitEvent('gift', { user: nameOf(tags, username), message: `раздал ${n} подписок`, value: n });
});
state.client.on('cheer', (ch, tags, message) => {
emitEvent('cheer', { user: nameOf(tags), message: String(message || ''), value: parseInt(tags && tags.bits, 10) || 0 });
});
state.client.on('raided', (ch, username, viewers) => {
emitEvent('raid', { user: username || 'Стример', message: '', value: parseInt(viewers, 10) || 0 });
});
console.log(`[WidgetCore:${ctx.widgetId}] Слушатели событий канала подключены`);
} catch (e) {
console.error('[WidgetCore] События канала не подключились:', e);
state.eventsBound = false;
}
}

/* ------------------------------------------------- события и релей команд */
function emitEvent(kind, payload) {
if (!state.isMaster || !payload) return;
const body = { ...payload, kind, eventId: `${kind}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}` };
console.log(`[WidgetCore:${ctx.widgetId}] Событие канала → ${kind}`, body);
try { const cb = ctx.callbacks.onTwitchEvent; if (cb) cb(kind, body); }
catch (e) { console.error('[WidgetCore] onTwitchEvent:', e); }
if (state.bus) { try { state.bus.postMessage({ type: 'EVENT', kind, payload: body }); } catch (e) { /* ignore */ } }
}

function relay(cmd, args, tags, message, meta) {
if (!ctx.hooks.isOnline()) return false;
const ok = ctx.hooks.sendRaw({
event: 'WIDGET_ACTION',
action: 'CHAT_COMMAND',
payload: {
cmd,
args: Array.isArray(args) ? args : [],
message: String(message || ''),
cmdId: meta.cmdId,
user: meta.user,
tags: {
username: tags && tags.username,
'display-name': tags && tags['display-name'],
mod: !!(tags && tags.mod),
badges: (tags && tags.badges) || {}
}
}
});
if (!ok) console.warn('[WidgetCore] CHAT_COMMAND не отправлен');
return ok;
}

function dispatch(payload) {
if (!payload || typeof payload.cmd !== 'string' || !payload.cmd.startsWith('!')) return;
const tags = payload.tags || {};
const meta = {
cmdId: payload.cmdId || null,
user: payload.user || tags['display-name'] || tags.username || 'модератор',
via: 'ws'
};
try {
const cb = ctx.callbacks.onTwitchCommand;
if (cb) cb(payload.cmd, payload.args || [], tags, payload.message || '', meta);
} catch (e) { console.error('[WidgetCore] onTwitchCommand (ws):', e); }
}

/* -------------------------------------------------------- follow-watcher */
function startFollowWatcher() {
if (state.followTimer) return;
const key = () => `uso_follow_count_${state.currentChannel}`;
const poll = async () => {
if (!state.isMaster || !state.currentChannel) return;
let count = NaN;
// Общий хаб: сервер уже опрашивает Twitch для goal/uptime — не плодим запросы.
if (!IS_LOCAL_FILE) {
const hub = await fetchJsonSafe(`http://${HOST}/api/twitch-user?login=${encodeURIComponent(state.currentChannel)}`);
if (hub && hub.ok && hub.user) count = Number(hub.user.followers);
}
if (!Number.isFinite(count)) {
const direct = await fetchJsonSafe(`https://api.ivr.fi/v2/twitch/user?login=${state.currentChannel}`);
if (Array.isArray(direct) && direct[0]) count = Number(direct[0].followers);
}
if (!Number.isFinite(count)) return;
let prev = null;
try { prev = parseInt(localStorage.getItem(key()) || '', 10); } catch (e) { /* ignore */ }
try { localStorage.setItem(key(), String(count)); } catch (e) { /* ignore */ }
if (prev === null || isNaN(prev)) return;
const delta = count - prev;
if (delta > 0) {
emitEvent('follow', { user: delta > 1 ? `${delta} новых фолловеров` : 'Новый фолловер', message: '', value: delta });
}
};
state.followTimer = setInterval(poll, FOLLOW_POLL_MS);
setTimeout(poll, 4000 + Math.floor(Math.random() * 3000));
}

/* ------------------------------------------------------------- lifecycle */
function setup(channel) {
if (typeof tmi === 'undefined' || !channel) return;
state.currentChannel = channel;
ensureBus();
if (state.electionInterval) clearInterval(state.electionInterval);
state.electionInterval = setInterval(() => checkMaster(), ELECTION_MS);
checkMaster();
startFollowWatcher();
}

function shutdown() {
if (state.electionInterval) { clearInterval(state.electionInterval); state.electionInterval = null; }
if (state.followTimer) { clearInterval(state.followTimer); state.followTimer = null; }
if (state.client) { try { state.client.disconnect(); } catch (e) { /* ignore */ } }
}

return {
get isMaster() { return state.isMaster; },
get client() { return state.client; },
get currentChannel() { return state.currentChannel; },
get bus() { return state.bus; },
setup, dispatch, broadcastState, shutdown
};
}