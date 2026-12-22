// ФАЙЛ: widgets/shared/core/config.js
/* ФАЙЛ: widgets/shared/core/config.js — v1
* ДОМЕН КОНФИГА. Единственная точка применения и записи конфига виджета.
*
* Состав:
*   • apply() — применение снимка/патча с инвариантом «ключ своего виджета есть всегда»;
*   • семантика replace:true — полный снимок, уже посчитанный из базового конфига
*     (CONFIG_PATCH / CONFIG_ACK / storage), ЗАМЕНЯЕТ состояние, а не сливается с ним:
*     иначе удалённые ключи «воскресают» из старой базы (merge не выражает удаление);
*   • дифф-запись UPDATE_CONFIG { patch, baseRev } с коалесцированием;
*   • ревизии, ресинк при разрыве, снимок в localStorage.
*
* Зависимости наружу — только через ctx.hooks (шина, TMI, смайлы),
* которые подставляет фасад. Прямых импортов других доменов нет.
*/
import {
isPlainObject, cloneValue, mergeConfigs, applyOps, diffOps, countOps
} from '../../../js/utils/configOps.js';
import {
CONFIG_KEY, IS_LOCAL_FILE, HOST, WRITE_COALESCE_MS, PERSIST_DEBOUNCE_MS
} from './env.js';

export function createConfig(ctx) {
const state = {
globalConfig: null,
rev: 0,
authoritative: false,
lastSig: '',
writeTimer: null,
persistTimer: null,
pendingOps: {}
};

/* ---------------------------------------------------------- применение */
function sig() {
try {
const c = state.globalConfig || {};
if (Array.isArray(ctx.watch) && ctx.watch.length) {
const subset = {};
ctx.watch.forEach(id => { subset[id] = (c.widgets || {})[id] || {}; });
return JSON.stringify([subset, c.twitchChannel || '']);
}
return JSON.stringify({ ...c, rev: 0 });
} catch (e) { return String(Date.now()); }
}

function notify(source) {
const s = sig();
if (s === state.lastSig) return;
state.lastSig = s;
try {
const cb = ctx.callbacks.onConfigUpdate;
if (cb) cb(state.globalConfig);
} catch (e) {
console.error(`[WidgetCore:${ctx.widgetId}] onConfigUpdate (${source}) упал:`, e);
}
}

/**
* Единственная точка применения конфига.
* authoritative=true — снимок с сервера: он полный, локальные хвосты отбрасываются.
* replace=true — incoming УЖЕ полный конфиг (результат applyOps или снапшот соседа):
* заменяем, а не сливаем, чтобы удалённые ключи не воскресали.
*/
function apply(raw, source = 'unknown', { authoritative = false, replace = false } = {}) {
const incoming = isPlainObject(raw) ? raw : {};
const base = (authoritative || replace) ? {} : (isPlainObject(state.globalConfig) ? state.globalConfig : {});
const next = mergeConfigs(base, incoming);
if (!isPlainObject(next.widgets)) next.widgets = {};
// ИНВАРИАНТ: ключ своего виджета есть всегда — иначе виджет навсегда останется скрытым.
if (!isPlainObject(next.widgets[ctx.widgetId])) {
next.widgets[ctx.widgetId] = {};
console.warn(`[WidgetCore:${ctx.widgetId}] В конфиге (${source}) не было ключа виджета — подставлен пустой, применяю дефолты виджета`);
}
state.globalConfig = next;
const rev = Number(incoming.rev);
if (Number.isFinite(rev)) state.rev = rev;
if (authoritative) {
state.authoritative = true;
persist(true);
}
notify(source);
const channel = String(next.twitchChannel || '').replace(/[@#]/g, '').trim().toLowerCase();
if (channel && channel !== ctx.hooks.currentChannel()) {
ctx.hooks.onChannelChanged(channel);
}
}

function reapply() {
state.lastSig = '';
if (state.globalConfig) notify('re-init');
}

function applyFull(data) { apply(data, 'ws-full', { authoritative: true }); }
function applyStorage(raw) { apply(raw, 'storage', { replace: true }); }

function applyPatch(ops, rev) {
if (!isPlainObject(ops) || countOps(ops) === 0) return;
const nextRev = Number(rev) || 0;
if (nextRev && nextRev <= state.rev) return;
const gap = nextRev > state.rev + 1;
const base = isPlainObject(state.globalConfig) ? state.globalConfig : { widgets: {} };
// applyOps уже посчитал полный конфиг (включая удаления) — ЗАМЕНЯЕМ, не сливаем.
apply(applyOps(base, ops), 'ws-patch', { replace: true });
state.rev = nextRev || (state.rev + 1);
persist(false);
if (gap) {
console.warn(`[WidgetCore:${ctx.widgetId}] Разрыв ревизий → запрашиваю полный снимок`);
ctx.hooks.requestConfig();
}
}

function applyAck(ops, rev) {
const nextRev = Number(rev) || 0;
if (nextRev > state.rev) state.rev = nextRev;
if (!isPlainObject(ops) || countOps(ops) === 0) return;
const base = isPlainObject(state.globalConfig) ? state.globalConfig : { widgets: {} };
// ACK несёт нормализованный сервером результат — тоже замена, а не слияние.
apply(applyOps(base, ops), 'ws-ack', { replace: true });
persist(false);
}

/* ------------------------------------------------------------- загрузка */
function load() {
let local = null;
try {
const raw = localStorage.getItem(CONFIG_KEY);
if (raw) local = JSON.parse(raw);
} catch (e) {
console.warn(`[WidgetCore:${ctx.widgetId}] Локальный снимок конфига повреждён:`, e.message);
}
if (isPlainObject(local)) apply(local, 'local');
else apply({ widgets: {} }, 'bootstrap');
if (IS_LOCAL_FILE) {
console.log(`[WidgetCore:${ctx.widgetId}] file:// — работаю автономно, без шины`);
return;
}
fetch(`http://${HOST}/api/config`)
.then(res => {
if (!res.ok) throw new Error('HTTP ' + res.status);
return res.json();
})
.then(cfg => apply(cfg, 'http', { authoritative: true }))
.catch(e => console.warn(`[WidgetCore:${ctx.widgetId}] /api/config недоступен:`, e.message))
.finally(() => ctx.hooks.connectWS());
}

/* -------------------------------------------------------------- запись */
/** Запись настроек виджета: отправляются ТОЛЬКО изменённые ключи. */
function updateWidgetConfig(widgetId, newWidgetData) {
const id = String(widgetId || '').toLowerCase();
if (!id || !isPlainObject(newWidgetData)) {
console.warn(`[WidgetCore:${ctx.widgetId}] updateWidgetConfig: некорректный вход`, widgetId);
return false;
}
if (!isPlainObject(state.globalConfig)) state.globalConfig = { widgets: {} };
if (!isPlainObject(state.globalConfig.widgets)) state.globalConfig.widgets = {};
const prev = isPlainObject(state.globalConfig.widgets[id]) ? state.globalConfig.widgets[id] : {};
const next = { ...cloneValue(prev), ...cloneValue(newWidgetData) };
const ops = diffOps(prev, next, { root: `widgets.${id}` });
state.globalConfig.widgets[id] = next;
notify('local-write');
if (countOps(ops) === 0) return true;
queueOps(ops);
return true;
}

function queueOps(ops) {
Object.assign(state.pendingOps, ops);
if (state.writeTimer) clearTimeout(state.writeTimer);
state.writeTimer = setTimeout(() => {
state.writeTimer = null;
flushOps();
}, WRITE_COALESCE_MS);
}

function flushOps() {
const ops = state.pendingOps;
state.pendingOps = {};
const n = countOps(ops);
if (!n) return;
if (!IS_LOCAL_FILE && ctx.hooks.sendRaw({ event: 'UPDATE_CONFIG', patch: ops, baseRev: state.rev })) {
console.log(`[WidgetCore:${ctx.widgetId}] Патч отправлен (${n}), baseRev=${state.rev}`);
return;
}
// Офлайн / file:// — сохраняем снимок, соседи подхватят через storage-событие.
persist(true);
}

/** Снимок пишет мастер либо первый авторитетный кадр. */
function persist(force) {
if (!isPlainObject(state.globalConfig)) return;
if (!force && !ctx.hooks.isMaster()) return;
if (state.persistTimer) clearTimeout(state.persistTimer);
state.persistTimer = setTimeout(() => {
state.persistTimer = null;
try { localStorage.setItem(CONFIG_KEY, JSON.stringify(state.globalConfig)); }
catch (e) { console.warn(`[WidgetCore:${ctx.widgetId}] Снимок не сохранён:`, e.message); }
}, force ? 0 : PERSIST_DEBOUNCE_MS);
}

function shutdown() {
if (state.writeTimer) { clearTimeout(state.writeTimer); state.writeTimer = null; }
if (state.persistTimer) { clearTimeout(state.persistTimer); state.persistTimer = null; }
}

return {
get globalConfig() { return state.globalConfig; },
get rev() { return state.rev; },
get authoritative() { return state.authoritative; },
apply, applyFull, applyPatch, applyAck, applyStorage,
reapply, load, updateWidgetConfig, shutdown
};
}