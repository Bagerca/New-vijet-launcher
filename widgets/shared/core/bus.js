// ФАЙЛ: widgets/shared/core/bus.js
/* ФАЙЛ: widgets/shared/core/bus.js — v3
* ТРАНСПОРТ + ШИНА + РЕЕСТР ВИДЖЕТОВ.
*
* НОВОЕ В v3 (пункт C): входящий SCENE_ACTIVE уходит в ctx.hooks.applySceneState.
* Это единственная новая ветка роутинга; всё остальное поведение v2 сохранено.
*
* СОХРАНЕНО ИЗ v2: пассивный зонд (core/perf.js) подмешивается в телеметрию
* (*_STATE, но не *_REQUEST_STATE) — ни одного нового кадра на шине.
* СОХРАНЕНО ИЗ v1: один WebSocket с backoff + jitter, периодический hello и
* запрос реестра, fallback на localStorage, storage-слушатели, реестр
* и право записи конфига.
*/
import {
  CONFIG_KEY, ACTION_KEY, IS_LOCAL_FILE, HOST,
  HELLO_MS, WS_MIN_MS, WS_MAX_MS, ROSTER_TTL
} from './env.js';
import { perfProbe } from './perf.js';

const TELEMETRY_RE = /_STATE$/;
const REQUEST_RE = /_REQUEST_STATE$/;

/** Телеметрия — это *_STATE, но не *_REQUEST_STATE (запрос состояния). */
function isTelemetry(action) {
  const a = String(action || '');
  return TELEMETRY_RE.test(a) && !REQUEST_RE.test(a);
}

export function createBus(ctx) {
  const state = {
    ws: null,
    retry: WS_MIN_MS,
    timer: null,
    helloTimer: null,
    roster: [],
    rosterTs: 0,
    serverProto: 1,
    storageBound: false
  };

  function isOpen() { return Boolean(state.ws && state.ws.readyState === 1); }

  /** Отправка JSON-кадра. false если сокет закрыт или send бросил. */
  function sendRaw(obj) {
    if (!isOpen()) return false;
    try { state.ws.send(JSON.stringify(obj)); return true; }
    catch (e) { console.warn('[WidgetCore] WS send не удался:', e.message); return false; }
  }

  function hello() {
    sendRaw({
      event: 'WIDGET_HELLO',
      widget: ctx.widgetId,
      source: ctx.source,
      instanceId: ctx.instanceId,
      master: ctx.hooks.isMaster(),
      proto: ctx.proto,
      rev: ctx.hooks.getRev()
    });
  }

  function requestConfig() { sendRaw({ event: 'CONFIG_REQUEST' }); }
  function requestRoster() { sendRaw({ event: 'WIDGET_ROSTER_REQUEST' }); }

  function teardown() {
    if (state.ws) {
      const old = state.ws;
      state.ws = null;
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      try { old.close(); } catch (e) { /* уже закрыт */ }
    }
  }

  function schedule() {
    if (IS_LOCAL_FILE) return;
    if (state.timer) clearTimeout(state.timer);
    const jitter = 0.75 + Math.random() * 0.5;
    const delay = Math.round(Math.min(state.retry, WS_MAX_MS) * jitter);
    state.timer = setTimeout(() => { state.timer = null; connect(); }, delay);
    state.retry = Math.min(Math.round(state.retry * 1.6), WS_MAX_MS);
  }

  function connect() {
    if (IS_LOCAL_FILE) return;
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    teardown();
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let sock;
    try { sock = new WebSocket(`${protocol}//${HOST}`); }
    catch (e) {
      console.warn(`[WidgetCore:${ctx.widgetId}] WS не создан:`, e.message);
      schedule();
      return;
    }
    state.ws = sock;
    sock.onopen = () => {
      if (state.ws !== sock) return;
      state.retry = WS_MIN_MS;
      hello();
      requestRoster();
      if (state.helloTimer) clearInterval(state.helloTimer);
      state.helloTimer = setInterval(() => { hello(); requestRoster(); }, HELLO_MS);
      if (!ctx.hooks.isAuthoritative()) requestConfig();
      try { const cb = ctx.callbacks.onSocketOpen; if (cb) cb(); }
      catch (e) { console.error('[WidgetCore] onSocketOpen:', e); }
    };
    sock.onmessage = (event) => {
      if (state.ws !== sock) return;
      let msg;
      try { msg = JSON.parse(event.data); }
      catch (e) { console.warn('[WidgetCore] Невалидный JSON от сервера'); return; }
      try {
        if (msg.event === 'SERVER_HELLO') { state.serverProto = Number(msg.protocol) || 1; return; }
        if (msg.event === 'CONFIG_UPDATED') { ctx.hooks.applyFull(msg.data); return; }
        if (msg.event === 'CONFIG_PATCH') { ctx.hooks.applyPatch(msg.ops, msg.rev); return; }
        if (msg.event === 'CONFIG_ACK') { ctx.hooks.applyAck(msg.ops, msg.rev); return; }
        if (msg.event === 'WIDGET_ACTION') {
          if (msg.action === 'WIDGET_ROSTER') applyRoster(msg.payload);
          if (msg.action === 'SCENE_ACTIVE') ctx.hooks.applySceneState(msg.payload);
          if (msg.action === 'CHAT_COMMAND') ctx.hooks.dispatchChatCommand(msg.payload);
          const cb = ctx.callbacks.onWidgetAction;
          if (cb) cb(msg.action, msg.payload);
        }
      } catch (e) {
        console.error(`[WidgetCore:${ctx.widgetId}] Ошибка обработки кадра:`, e);
      }
    };
    sock.onerror = () => { try { sock.close(); } catch (e) { /* ignore */ } };
    sock.onclose = () => {
      if (state.ws !== sock) return;
      state.ws = null;
      if (state.helloTimer) { clearInterval(state.helloTimer); state.helloTimer = null; }
      schedule();
    };
  }

  /* ------------------------------------------------- реестр и право записи */

  function applyRoster(payload) {
    state.roster = Array.isArray(payload && payload.widgets) ? payload.widgets : [];
    state.rosterTs = Number(payload && payload.ts) || Date.now();
  }

  function hasObsInstance(widgetId = ctx.widgetId) {
    if (!state.roster.length || Date.now() - state.rosterTs > ROSTER_TTL) return false;
    const id = String(widgetId || '').toLowerCase();
    return state.roster.some(w => w && w.widget === id && w.source === 'obs');
  }

  function canWriteConfig(widgetId = ctx.widgetId) {
    if (ctx.source === 'obs') return true;
    return !hasObsInstance(widgetId);
  }

  /* ------------------------------------------------------------- действия */

  /**
  * Единая точка исходящих действий. В телеметрию добавляется пассивный зонд:
  * новых кадров нет, растёт только уже летящий heartbeat (~140 байт).
  */
  function decorate(action, payload) {
    const base = (payload && typeof payload === 'object') ? payload : {};
    if (!isTelemetry(action)) return payload;
    try {
      const perf = perfProbe.sample();
      return perf ? { ...base, perf } : base;
    } catch (e) {
      return base;
    }
  }

  function sendAction(action, payload) {
    const body = decorate(action, payload);
    if (sendRaw({ event: 'WIDGET_ACTION', action, payload: body })) return true;
    try {
      localStorage.setItem(ACTION_KEY, JSON.stringify({ action, payload: body, _n: Date.now() + Math.random() }));
      return true;
    } catch (e) { return false; }
  }

  function setupStorageListeners() {
    if (state.storageBound) return;
    state.storageBound = true;
    window.addEventListener('storage', (e) => {
      if (e.key === CONFIG_KEY && e.newValue) {
        if (!IS_LOCAL_FILE && isOpen()) return;
        // Снапшот соседа — полный конфиг: замена, иначе удалённые ключи воскреснут.
        try { ctx.hooks.applyStorage(JSON.parse(e.newValue)); }
        catch (err) { console.warn('[WidgetCore] Битый конфиг в storage-событии:', err.message); }
      }
      if (e.key === ACTION_KEY && e.newValue) {
        if (!IS_LOCAL_FILE && isOpen()) return;
        try {
          const data = JSON.parse(e.newValue);
          const cb = ctx.callbacks.onWidgetAction;
          if (data && cb) cb(data.action, data.payload);
        } catch (err) { /* ignore */ }
      }
    });
  }

  function shutdown() {
    if (state.helloTimer) { clearInterval(state.helloTimer); state.helloTimer = null; }
    if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    teardown();
    perfProbe.shutdown();
  }

  return {
    get ws() { return state.ws; },
    get roster() { return state.roster; },
    get rosterTs() { return state.rosterTs; },
    isOpen, sendRaw, connect, requestConfig, requestRoster,
    hasObsInstance, canWriteConfig, sendAction, setupStorageListeners, shutdown
  };
}