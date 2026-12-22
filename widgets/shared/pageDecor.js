// ФАЙЛ: widgets/shared/pageDecor.js
/* ФАЙЛ: widgets/shared/pageDecor.js — v1
* ДЕКОР-РАНТАЙМ ДЛЯ СТРАНИЦ БЕЗ WidgetCore.
*
* Зачем: виджет «Фон Общения» (widgets/bg) — единственный оверлей без
* WidgetCore: у него собственный лёгкий script.js и свой сокет. Из-за этого
* generic decor-механизм до него не доезжал, и фон сцены «Общение» не участвовал
* в темах. Этот бутстраппер подключает тот же самый рантайм (core/decor.js)
* и тот же реестр тем — без дублирования логики монтажа.
*
* Он ТОЛЬКО ЧИТАЕТ конфиг: никаких записей, никакого TMI, никакого реестра
* виджетов и heartbeat-выборов мастера. Один read-only сокет + снимок.
*
* Подключение: одна строка <script type="module"> в странице без WidgetCore.
* На страницах с WidgetCore он не нужен — там рантайм уже поднят фасадом.
*/
import { createDecor } from './core/decor.js';
import './extensions.js';
import { isPlainObject } from '../../js/utils/configOps.js';

const CONFIG_KEY = 'stream_pack_config';
const IS_LOCAL_FILE = window.location.protocol === 'file:';
const HOST = window.location.host || 'localhost:42069';
const IS_PREVIEW = window.location.search.includes('preview=1');
const WS_MIN_MS = 1500;
const WS_MAX_MS = 15000;
const BOOT_FLAG = '__spPageDecorBooted';
const LOG = '[PageDecor]';

function detectWidgetId() {
try {
const m = window.location.pathname.match(/\/([a-z0-9_-]+)\/index\.html$/i);
if (m) return m[1].toLowerCase();
} catch (e) { /* нестандартный путь */ }
return 'unknown';
}

function boot() {
const ctx = {
widgetId: detectWidgetId(),
source: IS_PREVIEW ? 'preview' : 'obs'
};
const decor = createDecor(ctx);

let ws = null;
let wsTimer = null;
let retry = WS_MIN_MS;
let closed = false;

const apply = (config, source) => {
if (!isPlainObject(config)) return;
try {
decor.sync(config);
} catch (e) {
console.warn(`${LOG} применение конфига (${source}) упало:`, e);
}
};

const readSnapshot = () => {
try {
const raw = localStorage.getItem(CONFIG_KEY);
if (raw) apply(JSON.parse(raw), 'local');
} catch (e) {
console.warn(`${LOG} локальный снимок повреждён:`, e.message);
}
};

const teardownWS = () => {
if (wsTimer) { clearTimeout(wsTimer); wsTimer = null; }
if (ws) {
const old = ws;
ws = null;
old.onopen = old.onmessage = old.onerror = old.onclose = null;
try { old.close(); } catch (e) { /* уже закрыт */ }
}
};

const schedule = () => {
if (closed || IS_LOCAL_FILE) return;
if (wsTimer) clearTimeout(wsTimer);
const jitter = 0.75 + Math.random() * 0.5;
const delay = Math.round(Math.min(retry, WS_MAX_MS) * jitter);
wsTimer = setTimeout(() => { wsTimer = null; connect(); }, delay);
retry = Math.min(Math.round(retry * 1.6), WS_MAX_MS);
};

/**
* Сокет без WIDGET_HELLO: сервер считает такого клиента proto-1 и шлёт
* полные снимки CONFIG_UPDATED — патч-протокол здесь не нужен.
*/
function connect() {
if (closed || IS_LOCAL_FILE) return;
teardownWS();
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
let sock;
try { sock = new WebSocket(`${protocol}//${HOST}`); }
catch (e) {
console.warn(`${LOG} WS не создан:`, e.message);
schedule();
return;
}
ws = sock;
sock.onopen = () => {
if (ws !== sock) return;
retry = WS_MIN_MS;
console.log(`${LOG} ${ctx.widgetId} на связи с сервером (read-only)`);
};
sock.onmessage = (event) => {
if (ws !== sock) return;
let msg;
try { msg = JSON.parse(event.data); } catch (e) { return; }
if (msg && msg.event === 'CONFIG_UPDATED') apply(msg.data, 'ws');
};
sock.onerror = () => { try { sock.close(); } catch (e) { /* ignore */ } };
sock.onclose = () => {
if (ws !== sock) return;
ws = null;
schedule();
};
}

readSnapshot();

if (!IS_LOCAL_FILE) {
fetch(`http://${HOST}/api/config`)
.then(res => (res.ok ? res.json() : null))
.then(cfg => { if (cfg) apply(cfg, 'http'); })
.catch(e => console.warn(`${LOG} /api/config недоступен:`, e.message))
.finally(() => connect());
}

window.addEventListener('storage', (e) => {
if (e.key !== CONFIG_KEY || !e.newValue) return;
if (!IS_LOCAL_FILE && ws && ws.readyState === 1) return;
try { apply(JSON.parse(e.newValue), 'storage'); }
catch (err) { console.warn(`${LOG} битый конфиг в storage-событии:`, err.message); }
});

window.addEventListener('pagehide', () => {
closed = true;
teardownWS();
decor.shutdown();
});

console.log(`${LOG} запущен для «${ctx.widgetId}» (${ctx.source})`);
}

if (window[BOOT_FLAG]) {
console.warn(`${LOG} повторный бут пропущен — рантайм уже поднят на этой странице`);
} else {
window[BOOT_FLAG] = true;
try {
boot();
} catch (e) {
console.error(`${LOG} бут упал:`, e);
}
}