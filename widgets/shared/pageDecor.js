// ФАЙЛ: widgets/shared/pageDecor.js
/* ФАЙЛ: widgets/shared/pageDecor.js — v3
* ДЕКОР-РАНТАЙМ ДЛЯ СТРАНИЦ БЕЗ WidgetCore (виджет «Фон Общения»).
*
* НОВОЕ В v3:
*  • Пункт G: этот сокет — ЕДИНСТВЕННЫЙ транспорт страницы. widgets/bg/script.js
*    больше не открывает свой WebSocket и не делает свой fetch: раньше у фона
*    было ДВА соединения, два запроса конфига и два обработчика — второй сокет
*    и был тем самым неопознанным 20-м клиентом в отчёте метрик.
*    Прикладной код получает конфиг через DOM-событие 'sp:config' — слабая
*    связь без прямых импортов между рантаймом и виджетом.
*  • Пункт C: страница участвует в «сне» сцены наравне с остальными виджетами
*    (core/sleep.js). Орбы фона с blur(120px) — самый дорогой слой кадра,
*    на неактивной сцене они обязаны замереть.
*
* СОХРАНЕНО ИЗ v2: WIDGET_HELLO с proto:1 (страница понимает только полные
* снимки CONFIG_UPDATED) + телеметрия раз в 10 с с пассивным зондом.
* СОХРАНЕНО ИЗ v1: только чтение конфига, никаких записей, TMI и выборов мастера.
*/
import { createDecor } from './core/decor.js';
import { createSleep } from './core/sleep.js';
import { perfProbe } from './core/perf.js';
import './extensions.js';
import { isPlainObject } from '../../js/utils/configOps.js';

const CONFIG_KEY = 'stream_pack_config';
const IS_LOCAL_FILE = window.location.protocol === 'file:';
const HOST = window.location.host || 'localhost:42069';
const IS_PREVIEW = window.location.search.includes('preview=1');
const WS_MIN_MS = 1500;
const WS_MAX_MS = 15000;
const REPORT_MS = 10000;
const BOOT_FLAG = '__spPageDecorBooted';
const CONFIG_EVENT = 'sp:config';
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
    source: IS_PREVIEW ? 'preview' : 'obs',
    callbacks: {}
  };
  const instanceId = `${ctx.widgetId}-${Math.random().toString(36).slice(2, 9)}`;
  const stateAction = `${ctx.widgetId.toUpperCase()}_STATE`;
  const decor = createDecor(ctx);
  const sleep = createSleep(ctx);

  let ws = null;
  let wsTimer = null;
  let reportTimer = null;
  let retry = WS_MIN_MS;
  let closed = false;

  const apply = (config, source) => {
    if (!isPlainObject(config)) return;
    try {
      decor.sync(config);
    } catch (e) {
      console.warn(`${LOG} применение конфига (${source}) упало:`, e);
    }
    // Прикладной код страницы (bg/script.js) слушает это событие.
    try {
      window.dispatchEvent(new CustomEvent(CONFIG_EVENT, { detail: { config, source } }));
    } catch (e) {
      console.warn(`${LOG} событие ${CONFIG_EVENT} не разослано:`, e && e.message);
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

  const sendRaw = (obj) => {
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  };

  /** proto:1 сознательно — страница понимает только полные снимки конфига. */
  const hello = () => sendRaw({
    event: 'WIDGET_HELLO',
    widget: ctx.widgetId,
    source: ctx.source,
    instanceId,
    master: false,
    proto: 1
  });

  const report = () => {
    try {
      const perf = perfProbe.sample();
      sendRaw({
        event: 'WIDGET_ACTION',
        action: stateAction,
        payload: { source: ctx.source, readOnly: true, perf, ts: Date.now() }
      });
    } catch (e) {
      console.warn(`${LOG} телеметрия не отправлена:`, e && e.message);
    }
  };

  const stopReport = () => {
    if (reportTimer) { clearInterval(reportTimer); reportTimer = null; }
  };

  const startReport = () => {
    stopReport();
    reportTimer = setInterval(() => { hello(); report(); }, REPORT_MS);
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
      hello();
      report();
      startReport();
      console.log(`${LOG} ${ctx.widgetId} на связи с сервером (единственный транспорт страницы)`);
    };
    sock.onmessage = (event) => {
      if (ws !== sock) return;
      let msg;
      try { msg = JSON.parse(event.data); } catch (e) { return; }
      if (!msg) return;
      if (msg.event === 'CONFIG_UPDATED') { apply(msg.data, 'ws'); return; }
      if (msg.event === 'WIDGET_ACTION' && msg.action === 'SCENE_ACTIVE') sleep.apply(msg.payload);
    };
    sock.onerror = () => { try { sock.close(); } catch (e) { /* ignore */ } };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      stopReport();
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
    stopReport();
    teardownWS();
    perfProbe.shutdown();
    sleep.shutdown();
    decor.shutdown();
  });

  console.log(`${LOG} запущен для «${ctx.widgetId}» (${ctx.source}), телеметрия ${stateAction} каждые ${REPORT_MS / 1000} с`);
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