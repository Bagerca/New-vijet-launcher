/* ФАЙЛ: widgets/shared/WidgetCore.js — v7
 * РАНТАЙМ ВИДЖЕТА: контракт конфига, шина, TMI-лидер, реестр, данные Twitch.
 *
 * НОВОЕ В v7 ПРОТИВ v6:
 *   • Смайлы берутся с сервера одним запросом (/api/emotes). Сервер сам ходит
 *     в 7TV/BTTV/FFZ один раз на всех — вместо 18 × 6 = 108 обращений на старте.
 *     Прямой опрос провайдеров остался только как fallback для автономного file://.
 *   • Follow-watcher берёт профиль из общего хаба (/api/twitch-user), а не дёргает
 *     api.ivr.fi отдельно из каждого виджета.
 *
 * СОХРАНЕНО ИЗ v6 (контракт шага 2):
 *   1. КОНФИГ ПРИМЕНЯЕТСЯ ВСЕГДА — ключ своего виджета гарантирован, поэтому
 *      onConfigUpdate вызывается даже при пустом конфиге (виджет не залипает в hidden).
 *   2. ЗАПИСЬ ДИФФОМ — UPDATE_CONFIG { patch, baseRev }, чужие ключи не затираются.
 *   3. РЕВИЗИИ — CONFIG_PATCH / CONFIG_ACK / CONFIG_REQUEST, ресинк при разрыве.
 *   4. Один сокет + backoff с jitter, сниженная запись heartbeat в диск.
 */

import { PROTOCOL_VERSION } from '../../data/configContract.js';
import {
  isPlainObject, cloneValue, mergeConfigs, applyOps, diffOps, countOps
} from '../../js/utils/configOps.js';

const INSTANCE_ID = Math.random().toString(36).substring(2, 9);
const IS_LOCAL_FILE = window.location.protocol === 'file:';
const HOST = window.location.host || 'localhost:42069';
const IS_PREVIEW = window.location.search.includes('preview=1');

const CONFIG_KEY = 'stream_pack_config';
const ACTION_KEY = 'stream_pack_action';

const FOLLOW_POLL_MS = 60000;
const ROSTER_TTL = 20000;
const HELLO_MS = 5000;
const ELECTION_MS = 2000;

const WS_MIN_MS = 1000;
const WS_MAX_MS = 15000;
const WRITE_COALESCE_MS = 60;
const PERSIST_DEBOUNCE_MS = 800;

const EMOTE_CACHE_TTL = 6 * 3600 * 1000;
const HTTP_TIMEOUT_MS = 9000;

function detectWidgetId() {
  try {
    const m = window.location.pathname.match(/\/([a-z0-9_-]+)\/index\.html$/i);
    if (m) return m[1].toLowerCase();
  } catch (e) { /* нестандартный путь */ }
  return 'unknown';
}

/** fetch с таймаутом. Никогда не бросает — возвращает null при любой ошибке. */
async function fetchJsonSafe(url, timeoutMs = HTTP_TIMEOUT_MS) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeoutMs) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const WidgetCore = {
  globalConfig: null,
  ws: null,
  tmiClient: null,
  currentChannel: null,
  thirdPartyEmotes: new Map(),
  isMaster: false,
  bus: null,

  widgetId: detectWidgetId(),
  source: IS_PREVIEW ? 'preview' : 'obs',
  instanceId: INSTANCE_ID,
  proto: PROTOCOL_VERSION,

  roster: [],
  rosterTs: 0,
  rev: 0,

  /** Опциональный узкий список виджетов для сигнатуры (по умолчанию — весь конфиг). */
  watch: null,

  _inited: false,
  _authoritative: false,
  _serverProto: 1,
  _lastSig: '',

  _electionInterval: null,
  _helloTimer: null,
  _followTimer: null,
  _wsTimer: null,
  _wsRetry: WS_MIN_MS,
  _writeTimer: null,
  _persistTimer: null,
  _emotesLoading: null,
  _pendingOps: {},
  _eventsBound: false,

  callbacks: {
    onConfigUpdate: (config) => {},
    onTwitchCommand: (cmd, args, tags, message, meta) => {},
    onTwitchMessage: (tags, message) => {},
    onTwitchEvent: (kind, payload) => {},
    onWidgetAction: (action, payload) => {},
    onMasterStatusChange: (isMaster) => {},
    onSocketOpen: () => {}
  },

  /* ------------------------------------------------------------ жизненный цикл */

  init: function(callbacks = {}) {
    const { widgetId, source, watch, ...rest } = callbacks;
    if (widgetId) this.widgetId = String(widgetId).toLowerCase();
    if (source) this.source = String(source);
    if (Array.isArray(watch) && watch.length) this.watch = watch.map(x => String(x).toLowerCase());
    this.callbacks = { ...this.callbacks, ...rest };

    if (this._inited) {
      console.log(`[WidgetCore:${this.widgetId}] Повторный init — только переприменяю конфиг`);
      this._lastSig = '';
      if (this.globalConfig) this._notifyConfig('re-init');
      return;
    }
    this._inited = true;

    this._setupStorageListeners();
    window.addEventListener('pagehide', () => this.shutdown());
    this._loadConfig();
    console.log(`[WidgetCore:${this.widgetId}] v7 запущен (${this.source}), протокол ${this.proto}`);
  },

  shutdown: function() {
    if (this._electionInterval) { clearInterval(this._electionInterval); this._electionInterval = null; }
    if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
    if (this._followTimer) { clearInterval(this._followTimer); this._followTimer = null; }
    if (this._wsTimer) { clearTimeout(this._wsTimer); this._wsTimer = null; }
    if (this._writeTimer) { clearTimeout(this._writeTimer); this._writeTimer = null; }
    if (this._persistTimer) { clearTimeout(this._persistTimer); this._persistTimer = null; }
    this._teardownWS();
    if (this.tmiClient) { try { this.tmiClient.disconnect(); } catch (e) { /* ignore */ } }
  },

  /* --------------------------------------------------------------- конфиг */

  _configSig: function() {
    try {
      const c = this.globalConfig || {};
      if (Array.isArray(this.watch) && this.watch.length) {
        const subset = {};
        this.watch.forEach(id => { subset[id] = (c.widgets || {})[id] || {}; });
        return JSON.stringify([subset, c.twitchChannel || '']);
      }
      return JSON.stringify({ ...c, rev: 0 });
    } catch (e) { return String(Date.now()); }
  },

  _notifyConfig: function(source) {
    const sig = this._configSig();
    if (sig === this._lastSig) return;
    this._lastSig = sig;
    try {
      if (this.callbacks.onConfigUpdate) this.callbacks.onConfigUpdate(this.globalConfig);
    } catch (e) {
      console.error(`[WidgetCore:${this.widgetId}] onConfigUpdate (${source}) упал:`, e);
    }
  },

  /**
   * Единственная точка применения конфига.
   * authoritative=true — снимок с сервера: он полный, локальные хвосты отбрасываются.
   */
  _applyConfig: function(raw, source = 'unknown', { authoritative = false } = {}) {
    const incoming = isPlainObject(raw) ? raw : {};
    const base = authoritative ? {} : (isPlainObject(this.globalConfig) ? this.globalConfig : {});
    const next = mergeConfigs(base, incoming);

    if (!isPlainObject(next.widgets)) next.widgets = {};
    // ИНВАРИАНТ: ключ своего виджета есть всегда — иначе виджет навсегда останется скрытым.
    if (!isPlainObject(next.widgets[this.widgetId])) {
      next.widgets[this.widgetId] = {};
      console.warn(`[WidgetCore:${this.widgetId}] В конфиге (${source}) не было ключа виджета — подставлен пустой, применяю дефолты виджета`);
    }

    this.globalConfig = next;

    const rev = Number(incoming.rev);
    if (Number.isFinite(rev)) this.rev = rev;

    if (authoritative) {
      this._authoritative = true;
      this._persistSnapshot(true);
    }

    this._notifyConfig(source);

    const channel = String(next.twitchChannel || '').replace(/[@#]/g, '').trim().toLowerCase();
    if (channel && channel !== this.currentChannel) {
      this._loadThirdPartyEmotes(channel);
      this._setupTMI(channel);
    }
  },

  /** Совместимость со старым внутренним именем. */
  _handleNewConfig: function(config) { this._applyConfig(config, 'legacy'); },

  _loadConfig: function() {
    let local = null;
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (raw) local = JSON.parse(raw);
    } catch (e) {
      console.warn(`[WidgetCore:${this.widgetId}] Локальный снимок конфига повреждён:`, e.message);
    }

    if (isPlainObject(local)) this._applyConfig(local, 'local');
    else this._applyConfig({ widgets: {} }, 'bootstrap');

    if (IS_LOCAL_FILE) {
      console.log(`[WidgetCore:${this.widgetId}] file:// — работаю автономно, без шины`);
      return;
    }

    fetch(`http://${HOST}/api/config`)
      .then(res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(cfg => this._applyConfig(cfg, 'http', { authoritative: true }))
      .catch(e => console.warn(`[WidgetCore:${this.widgetId}] /api/config недоступен:`, e.message))
      .finally(() => this._setupWS());
  },

  /**
   * Запись настроек виджета. Отправляются ТОЛЬКО изменённые ключи.
   * @returns {boolean} успех локального применения
   */
  updateWidgetConfig: function(widgetId, newWidgetData) {
    const id = String(widgetId || '').toLowerCase();
    if (!id || !isPlainObject(newWidgetData)) {
      console.warn(`[WidgetCore:${this.widgetId}] updateWidgetConfig: некорректный вход`, widgetId);
      return false;
    }

    if (!isPlainObject(this.globalConfig)) this.globalConfig = { widgets: {} };
    if (!isPlainObject(this.globalConfig.widgets)) this.globalConfig.widgets = {};

    const prev = isPlainObject(this.globalConfig.widgets[id]) ? this.globalConfig.widgets[id] : {};
    const next = { ...cloneValue(prev), ...cloneValue(newWidgetData) };
    const ops = diffOps(prev, next, { root: `widgets.${id}` });

    this.globalConfig.widgets[id] = next;
    this._notifyConfig('local-write');

    if (countOps(ops) === 0) return true;
    this._queueOps(ops);
    return true;
  },

  _queueOps: function(ops) {
    Object.assign(this._pendingOps, ops);
    if (this._writeTimer) clearTimeout(this._writeTimer);
    this._writeTimer = setTimeout(() => {
      this._writeTimer = null;
      this._flushOps();
    }, WRITE_COALESCE_MS);
  },

  _flushOps: function() {
    const ops = this._pendingOps;
    this._pendingOps = {};
    const n = countOps(ops);
    if (!n) return;

    if (!IS_LOCAL_FILE && this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(JSON.stringify({ event: 'UPDATE_CONFIG', patch: ops, baseRev: this.rev }));
        console.log(`[WidgetCore:${this.widgetId}] Патч отправлен (${n}), baseRev=${this.rev}`);
        return;
      } catch (e) {
        console.warn(`[WidgetCore:${this.widgetId}] Патч не отправлен:`, e.message);
      }
    }
    // Офлайн / file:// — сохраняем снимок, соседи подхватят через storage-событие.
    this._persistSnapshot(true);
  },

  /** Все страницы одного origin делят localStorage: снимок пишет мастер либо первый авторитетный кадр. */
  _persistSnapshot: function(force) {
    if (!isPlainObject(this.globalConfig)) return;
    if (!force && !this.isMaster) return;
    if (this._persistTimer) clearTimeout(this._persistTimer);
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      try { localStorage.setItem(CONFIG_KEY, JSON.stringify(this.globalConfig)); }
      catch (e) { console.warn(`[WidgetCore:${this.widgetId}] Снимок не сохранён:`, e.message); }
    }, force ? 0 : PERSIST_DEBOUNCE_MS);
  },

  _applyPatch: function(ops, rev) {
    if (!isPlainObject(ops) || countOps(ops) === 0) return;
    const nextRev = Number(rev) || 0;
    if (nextRev && nextRev <= this.rev) return;
    const gap = nextRev > this.rev + 1;

    const base = isPlainObject(this.globalConfig) ? this.globalConfig : { widgets: {} };
    this._applyConfig(applyOps(base, ops), 'ws-patch');
    this.rev = nextRev || (this.rev + 1);
    this._persistSnapshot(false);

    if (gap) {
      console.warn(`[WidgetCore:${this.widgetId}] Разрыв ревизий → запрашиваю полный снимок`);
      this._requestConfig();
    }
  },

  _applyAck: function(ops, rev) {
    const nextRev = Number(rev) || 0;
    if (nextRev > this.rev) this.rev = nextRev;
    if (!isPlainObject(ops) || countOps(ops) === 0) return;
    const base = isPlainObject(this.globalConfig) ? this.globalConfig : { widgets: {} };
    this._applyConfig(applyOps(base, ops), 'ws-ack');
    this._persistSnapshot(false);
  },

  _requestConfig: function() {
    if (!this.ws || this.ws.readyState !== 1) return;
    try { this.ws.send(JSON.stringify({ event: 'CONFIG_REQUEST' })); }
    catch (e) { /* ignore */ }
  },

  /* --------------------------------------------------------------- шина */

  sendAction: function(action, payload) {
    if (this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(JSON.stringify({ event: 'WIDGET_ACTION', action, payload }));
        return true;
      } catch (e) { console.warn('[WidgetCore] WS send упал, пробую шину:', e.message); }
    }
    try {
      localStorage.setItem(ACTION_KEY, JSON.stringify({ action, payload, _n: Date.now() + Math.random() }));
      return true;
    } catch (e) { return false; }
  },

  broadcastState: function(payload) {
    if (this.isMaster && this.bus) {
      try { this.bus.postMessage({ type: 'SYNC_STATE', payload }); } catch (e) { /* ignore */ }
    }
  },

  _hello: function() {
    if (!this.ws || this.ws.readyState !== 1) return;
    try {
      this.ws.send(JSON.stringify({
        event: 'WIDGET_HELLO',
        widget: this.widgetId,
        source: this.source,
        instanceId: this.instanceId,
        master: this.isMaster,
        proto: this.proto,
        rev: this.rev
      }));
    } catch (e) { /* ignore */ }
  },

  _requestRoster: function() {
    if (this.ws && this.ws.readyState === 1) {
      try { this.ws.send(JSON.stringify({ event: 'WIDGET_ROSTER_REQUEST' })); } catch (e) { /* ignore */ }
    }
  },

  _teardownWS: function() {
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      try { old.close(); } catch (e) { /* ignore */ }
    }
  },

  _scheduleReconnect: function() {
    if (IS_LOCAL_FILE) return;
    if (this._wsTimer) clearTimeout(this._wsTimer);
    const jitter = 0.75 + Math.random() * 0.5;
    const delay = Math.round(Math.min(this._wsRetry, WS_MAX_MS) * jitter);
    this._wsTimer = setTimeout(() => { this._wsTimer = null; this._setupWS(); }, delay);
    this._wsRetry = Math.min(Math.round(this._wsRetry * 1.6), WS_MAX_MS);
  },

  _setupWS: function() {
    if (IS_LOCAL_FILE) return;
    if (this._wsTimer) { clearTimeout(this._wsTimer); this._wsTimer = null; }
    this._teardownWS();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let sock;
    try { sock = new WebSocket(`${protocol}//${HOST}`); }
    catch (e) {
      console.warn(`[WidgetCore:${this.widgetId}] WS не создан:`, e.message);
      this._scheduleReconnect();
      return;
    }
    this.ws = sock;

    sock.onopen = () => {
      if (this.ws !== sock) return;
      this._wsRetry = WS_MIN_MS;
      this._hello();
      this._requestRoster();
      if (this._helloTimer) clearInterval(this._helloTimer);
      this._helloTimer = setInterval(() => { this._hello(); this._requestRoster(); }, HELLO_MS);
      if (!this._authoritative) this._requestConfig();
      try { if (this.callbacks.onSocketOpen) this.callbacks.onSocketOpen(); }
      catch (e) { console.error('[WidgetCore] onSocketOpen:', e); }
    };

    sock.onmessage = (event) => {
      if (this.ws !== sock) return;
      let msg;
      try { msg = JSON.parse(event.data); }
      catch (e) { console.warn('[WidgetCore] Невалидный JSON от сервера'); return; }
      try {
        if (msg.event === 'SERVER_HELLO') { this._serverProto = Number(msg.protocol) || 1; return; }
        if (msg.event === 'CONFIG_UPDATED') { this._applyConfig(msg.data, 'ws-full', { authoritative: true }); return; }
        if (msg.event === 'CONFIG_PATCH') { this._applyPatch(msg.ops, msg.rev); return; }
        if (msg.event === 'CONFIG_ACK') { this._applyAck(msg.ops, msg.rev); return; }
        if (msg.event === 'WIDGET_ACTION') {
          if (msg.action === 'WIDGET_ROSTER') this._applyRoster(msg.payload);
          if (msg.action === 'CHAT_COMMAND') this._dispatchChatCommand(msg.payload);
          if (this.callbacks.onWidgetAction) this.callbacks.onWidgetAction(msg.action, msg.payload);
        }
      } catch (e) {
        console.error(`[WidgetCore:${this.widgetId}] Ошибка обработки кадра:`, e);
      }
    };

    sock.onerror = () => { try { sock.close(); } catch (e) { /* ignore */ } };

    sock.onclose = () => {
      if (this.ws !== sock) return;
      this.ws = null;
      if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
      this._scheduleReconnect();
    };
  },

  _setupStorageListeners: function() {
    window.addEventListener('storage', (e) => {
      if (e.key === CONFIG_KEY && e.newValue) {
        if (!IS_LOCAL_FILE && this.ws && this.ws.readyState === 1) return;
        try { this._applyConfig(JSON.parse(e.newValue), 'storage'); }
        catch (err) { console.warn('[WidgetCore] Битый конфиг в storage-событии:', err.message); }
      }
      if (e.key === ACTION_KEY && e.newValue) {
        if (!IS_LOCAL_FILE && this.ws && this.ws.readyState === 1) return;
        try {
          const data = JSON.parse(e.newValue);
          if (data && this.callbacks.onWidgetAction) this.callbacks.onWidgetAction(data.action, data.payload);
        } catch (err) { /* ignore */ }
      }
    });
  },

  /* ---------------- реестр виджетов и право записи конфига ---------------- */

  _applyRoster: function(payload) {
    this.roster = Array.isArray(payload && payload.widgets) ? payload.widgets : [];
    this.rosterTs = Number(payload && payload.ts) || Date.now();
  },

  hasObsInstance: function(widgetId = this.widgetId) {
    if (!this.roster.length || Date.now() - this.rosterTs > ROSTER_TTL) return false;
    const id = String(widgetId || '').toLowerCase();
    return this.roster.some(w => w && w.widget === id && w.source === 'obs');
  },

  canWriteConfig: function(widgetId = this.widgetId) {
    if (this.source === 'obs') return true;
    return !this.hasObsInstance(widgetId);
  },

  /* ---------------- команды чата: ретрансляция по WS ---------------- */

  _relayChatCommand: function(cmd, args, tags, message, meta) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try {
      this.ws.send(JSON.stringify({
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
      }));
      return true;
    } catch (e) {
      console.warn('[WidgetCore] CHAT_COMMAND не отправлен:', e);
      return false;
    }
  },

  _dispatchChatCommand: function(payload) {
    if (!payload || typeof payload.cmd !== 'string' || !payload.cmd.startsWith('!')) return;
    const tags = payload.tags || {};
    const meta = {
      cmdId: payload.cmdId || null,
      user: payload.user || tags['display-name'] || tags.username || 'модератор',
      via: 'ws'
    };
    try {
      if (this.callbacks.onTwitchCommand) {
        this.callbacks.onTwitchCommand(payload.cmd, payload.args || [], tags, payload.message || '', meta);
      }
    } catch (e) { console.error('[WidgetCore] onTwitchCommand (ws):', e); }
  },

  _emitEvent: function(kind, payload) {
    if (!this.isMaster || !payload) return;
    const body = { ...payload, kind, eventId: `${kind}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}` };
    console.log(`[WidgetCore:${this.widgetId}] Событие канала → ${kind}`, body);
    try { if (this.callbacks.onTwitchEvent) this.callbacks.onTwitchEvent(kind, body); }
    catch (e) { console.error('[WidgetCore] onTwitchEvent:', e); }
    if (this.bus) { try { this.bus.postMessage({ type: 'EVENT', kind, payload: body }); } catch (e) { /* ignore */ } }
  },

  /* ------------------------------------------------------------------ TMI */

  _setupTMI: async function(channel) {
    if (typeof tmi === 'undefined' || !channel) return;
    this.currentChannel = channel;

    if (!this.bus) {
      try {
        this.bus = new BroadcastChannel('stream_pack_tmi_bus');
        this.bus.onmessage = (e) => {
          const d = e.data || {};
          if (d.type === 'EVENT') {
            try { if (this.callbacks.onTwitchEvent) this.callbacks.onTwitchEvent(d.kind, d.payload); }
            catch (err) { console.error('[WidgetCore] EVENT:', err); }
            return;
          }
          if (this.isMaster) return;
          if (d.type === 'MSG') {
            if (this.callbacks.onTwitchMessage) this.callbacks.onTwitchMessage(d.tags, d.message);
          } else if (d.type === 'CMD') {
            const meta = {
              cmdId: d.cmdId || null,
              user: d.user || (d.tags && (d.tags['display-name'] || d.tags.username)) || 'модератор',
              via: 'bus'
            };
            if (this.callbacks.onTwitchCommand) this.callbacks.onTwitchCommand(d.cmd, d.args, d.tags, d.message, meta);
          } else if (d.type === 'SYNC_STATE') {
            if (this.callbacks.onWidgetAction) this.callbacks.onWidgetAction('SYNC_STATE', d.payload);
          }
        };
      } catch (e) { console.warn('[WidgetCore] BroadcastChannel недоступен:', e.message); }
    }

    if (this._electionInterval) clearInterval(this._electionInterval);
    this._electionInterval = setInterval(() => this._checkMaster(), ELECTION_MS);
    this._checkMaster();
    this._startFollowWatcher();
  },

  _checkMaster: function() {
    const now = Date.now();

    // Heartbeat «в OBS есть живой виджет» пишет мастер или страница, у которой сигнал протух.
    // Раньше писали все 18 страниц каждые 2 секунды — постоянный дисковый I/O в CEF.
    if (!IS_PREVIEW) {
      let obsHb = 0;
      try { obsHb = parseInt(localStorage.getItem('TMI_OBS_HEARTBEAT') || '0', 10) || 0; } catch (e) { /* ignore */ }
      if (this.isMaster || now - obsHb > 3000) {
        try { localStorage.setItem('TMI_OBS_HEARTBEAT', String(now)); } catch (e) { /* ignore */ }
      }
    }

    if (IS_PREVIEW) {
      let obsHb = 0;
      try { obsHb = parseInt(localStorage.getItem('TMI_OBS_HEARTBEAT') || '0', 10) || 0; } catch (e) { /* ignore */ }
      if (now - obsHb < 4000) {
        if (this.isMaster) {
          this.isMaster = false;
          if (this.tmiClient) { try { this.tmiClient.disconnect(); } catch (e) { /* ignore */ } }
          if (this.callbacks.onMasterStatusChange) this.callbacks.onMasterStatusChange(false);
        }
        return;
      }
    }

    let lastHb = 0;
    try { lastHb = parseInt(localStorage.getItem('TMI_HEARTBEAT') || '0', 10) || 0; } catch (e) { /* ignore */ }

    if (this.isMaster) {
      try { localStorage.setItem('TMI_HEARTBEAT', String(now)); } catch (e) { /* ignore */ }
      return;
    }

    if (now - lastHb > 4000) {
      this.isMaster = true;
      try {
        localStorage.setItem('TMI_MASTER_ID', INSTANCE_ID);
        localStorage.setItem('TMI_HEARTBEAT', String(now));
      } catch (e) { /* ignore */ }
      console.log(`[WidgetCore:${this.widgetId}] Стал мастером (${this.source})`);
      if (this.callbacks.onMasterStatusChange) this.callbacks.onMasterStatusChange(true);
      this._connectTMI();
    }
  },

  _bindTmiEvents: function() {
    if (this._eventsBound || !this.tmiClient) return;
    this._eventsBound = true;
    const nameOf = (tags, fb) => (tags && (tags['display-name'] || tags.login || tags.username)) || fb || 'Зритель';
    try {
      this.tmiClient.on('subscription', (ch, username, method, message, tags) => {
        this._emitEvent('sub', { user: nameOf(tags, username), message: String(message || ''), value: 0 });
      });
      this.tmiClient.on('resub', (ch, username, months, message, tags) => {
        this._emitEvent('resub', { user: nameOf(tags, username), message: String(message || ''), value: parseInt(months, 10) || 1 });
      });
      this.tmiClient.on('subgift', (ch, username, streak, recipient, methods, tags) => {
        this._emitEvent('gift', { user: nameOf(tags, username), message: recipient ? `для ${recipient}` : '', value: 1 });
      });
      this.tmiClient.on('submysterygift', (ch, username, count, methods, tags) => {
        const n = parseInt(count, 10) || 1;
        this._emitEvent('gift', { user: nameOf(tags, username), message: `раздал ${n} подписок`, value: n });
      });
      this.tmiClient.on('cheer', (ch, tags, message) => {
        this._emitEvent('cheer', { user: nameOf(tags), message: String(message || ''), value: parseInt(tags && tags.bits, 10) || 0 });
      });
      this.tmiClient.on('raided', (ch, username, viewers) => {
        this._emitEvent('raid', { user: username || 'Стример', message: '', value: parseInt(viewers, 10) || 0 });
      });
      console.log(`[WidgetCore:${this.widgetId}] Слушатели событий канала подключены`);
    } catch (e) {
      console.error('[WidgetCore] События канала не подключились:', e);
      this._eventsBound = false;
    }
  },

  _startFollowWatcher: function() {
    if (this._followTimer) return;
    const key = () => `uso_follow_count_${this.currentChannel}`;

    const poll = async () => {
      if (!this.isMaster || !this.currentChannel) return;
      let count = NaN;
      // Общий хаб: сервер уже опрашивает Twitch для goal/uptime — не плодим запросы.
      if (!IS_LOCAL_FILE) {
        const hub = await fetchJsonSafe(`http://${HOST}/api/twitch-user?login=${encodeURIComponent(this.currentChannel)}`);
        if (hub && hub.ok && hub.user) count = Number(hub.user.followers);
      }
      if (!Number.isFinite(count)) {
        const direct = await fetchJsonSafe(`https://api.ivr.fi/v2/twitch/user?login=${this.currentChannel}`);
        if (Array.isArray(direct) && direct[0]) count = Number(direct[0].followers);
      }
      if (!Number.isFinite(count)) return;

      let prev = null;
      try { prev = parseInt(localStorage.getItem(key()) || '', 10); } catch (e) { /* ignore */ }
      try { localStorage.setItem(key(), String(count)); } catch (e) { /* ignore */ }
      if (prev === null || isNaN(prev)) return;

      const delta = count - prev;
      if (delta > 0) {
        this._emitEvent('follow', { user: delta > 1 ? `${delta} новых фолловеров` : 'Новый фолловер', message: '', value: delta });
      }
    };

    this._followTimer = setInterval(poll, FOLLOW_POLL_MS);
    setTimeout(poll, 4000 + Math.floor(Math.random() * 3000));
  },

  _connectTMI: async function() {
    if (this.tmiClient) { try { await this.tmiClient.disconnect(); } catch (e) { /* ignore */ } }
    this._eventsBound = false;
    this.tmiClient = new tmi.Client({ channels: [this.currentChannel] });

    this.tmiClient.on('message', (chan, tags, message) => {
      if (this.callbacks.onTwitchMessage) this.callbacks.onTwitchMessage(tags, message);
      if (this.bus) { try { this.bus.postMessage({ type: 'MSG', tags, message }); } catch (e) { /* ignore */ } }

      const isMod = tags.mod || (tags.badges && tags.badges.broadcaster === '1') || tags.username === this.currentChannel;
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
        if (this.callbacks.onTwitchCommand) this.callbacks.onTwitchCommand(cmd, args, tags, message, meta);
        if (this.bus) {
          try { this.bus.postMessage({ type: 'CMD', cmd, args, tags, message, cmdId: meta.cmdId, user: meta.user }); }
          catch (e) { /* ignore */ }
        }
        this._relayChatCommand(cmd, args, tags, message, meta);
      }
    });

    this._bindTmiEvents();
    try {
      await this.tmiClient.connect();
      console.log(`[WidgetCore:${this.widgetId}] TMI подключён к #${this.currentChannel}`);
    } catch (e) {
      console.warn('[WidgetCore] TMI не подключился:', e && e.message);
    }
  },

  /* -------------------------------------------------------------- смайлы */

  parseMessageToHTML: function(text, twitchEmotes) {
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
        else if (this.thirdPartyEmotes.has(part)) tokens.push({ type: 'emote', url: this.thirdPartyEmotes.get(part), alt: part });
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
  },

  getEmotesFromMessage: function(text, twitchEmotes) {
    const result = [];
    if (twitchEmotes) {
      Object.entries(twitchEmotes).forEach(([id, positions]) => {
        result.push({ url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/3.0`, count: positions.length });
      });
    }
    const counts = {};
    String(text || '').split(/\s+/).forEach(w => {
      if (this.thirdPartyEmotes.has(w)) counts[w] = (counts[w] || 0) + 1;
    });
    Object.entries(counts).forEach(([name, count]) => result.push({ url: this.thirdPartyEmotes.get(name), count }));
    return result;
  },

  _readEmoteCache: function(cacheKey) {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.emotes)) return null;
      if (Date.now() - Number(parsed.ts || 0) > EMOTE_CACHE_TTL) return null;
      return new Map(parsed.emotes);
    } catch (e) { return null; }
  },

  /** Основной путь: один запрос к серверу, который уже собрал всё для всех виджетов. */
  _fetchServerEmotes: async function(channelLogin) {
    const data = await fetchJsonSafe(`http://${HOST}/api/emotes?channel=${encodeURIComponent(channelLogin)}`);
    if (!data || !data.ok || !Array.isArray(data.emotes) || data.emotes.length === 0) return null;
    console.log(`[WidgetCore:${this.widgetId}] Смайлы с сервера: ${data.count}${data.stale ? ' (кэш)' : ''}`);
    return new Map(data.emotes);
  },

  /** Fallback для автономного file:// — прямо к провайдерам. */
  _fetchDirectEmotes: async function(channelLogin) {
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
  },

  _loadThirdPartyEmotes: async function(channelLogin, force = false) {
    const cacheKey = `uso_emotes_cache_${channelLogin}`;
    if (this._emotesLoading === channelLogin) return;

    if (!force) {
      const cached = this._readEmoteCache(cacheKey);
      if (cached) { this.thirdPartyEmotes = cached; return; }
    }

    this._emotesLoading = channelLogin;
    try {
      let map = null;
      if (!IS_LOCAL_FILE) map = await this._fetchServerEmotes(channelLogin);
      if (!map) map = await this._fetchDirectEmotes(channelLogin);

      if (map && map.size) {
        this.thirdPartyEmotes = map;
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), emotes: Array.from(map.entries()) }));
        } catch (e) { /* переполнение — не критично */ }
        console.log(`[WidgetCore:${this.widgetId}] Смайлов в словаре: ${map.size}`);
      } else {
        console.warn(`[WidgetCore:${this.widgetId}] Смайлы не загружены — чат покажет нативные Twitch`);
      }
    } catch (e) {
      console.warn(`[WidgetCore:${this.widgetId}] Загрузка смайлов упала:`, e && e.message);
    } finally {
      this._emotesLoading = null;
    }
  }
};