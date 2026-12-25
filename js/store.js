// ФАЙЛ: js/store.js
/* ФАЙЛ: js/store.js — v5.1 (патч-протокол proto 2; QUIET_ACTIONS очищен от выведенных виджетов)
*
* ЧТО ИЗМЕНИЛОСЬ ПО СРАВНЕНИЮ С v4.3:
*  • Запись конфига — только изменённые пути (UPDATE_CONFIG { patch, baseRev }),
*    а не весь объект. Потерять чужие ключи стало невозможно, трафик упал на порядок.
*  • Приём CONFIG_PATCH / CONFIG_ACK / SERVER_HELLO; отслеживание ревизии (rev).
*    Разрыв ревизий → автоматический запрос полного снимка (CONFIG_REQUEST).
*  • Полный снимок на входе (getConfig при старте, IPC-пуш) применяется как
*    синхронизация и НЕ порождает запись — раньше это был скрытый шторм на старте.
*  • Один сокет, backoff с jitter, периодический hello (иначе сервер вычистит из реестра).
*  • Атомарные пути и версия протокола берутся из data/configContract.js.
*
* v5.1: из QUIET_ACTIONS убраны *_REQUEST_STATE виджетов alerts/shoutout/tts/particles —
* они выведены из пака. Поведение остальных подписок не изменилось.
*
* Публичный API сохранён полностью: getState/state, setState, subscribe, onAction,
* updateConfig, syncFromRemote, resetWidgetToDefaults, broadcastAction, addLog,
* clearLogs, notify, setUpdateInfo, setPackInfo, setCompositeInfo,
* ensureConnection, isServerOnline.
*/
import { widgetsManifest } from '../data/widgetsManifest.js';
import { PROTOCOL_VERSION } from '../data/configContract.js';
import {
  isPlainObject, cloneValue, mergeConfigs, applyOps, diffOps, countOps
} from './utils/configOps.js';

/* Служебные опросы состояния: не пишутся в журнал и не пугают предупреждениями. */
const QUIET_ACTIONS = new Set([
  'REQUEST_PLAYER_SYNC', 'REQUEST_SYNC_STATE',
  'WIDGET_ROSTER_REQUEST',
  'CHAT_REQUEST_STATE',
  'DEATHS_REQUEST_STATE', 'SOCIALS_REQUEST_STATE', 'FRAME_REQUEST_STATE',
  'UPTIME_REQUEST_STATE', 'GOAL_REQUEST_STATE', 'TICKER_REQUEST_STATE',
  'BLUR_REQUEST_STATE', 'EMOTES_REQUEST_STATE',
  'STARTSCREEN_REQUEST_STATE', 'ENDSCREEN_REQUEST_STATE',
  'COMPOSITE_STATE', 'COMPOSITE_REFRESH_DONE'
]);

const WS_URL = 'ws://127.0.0.1:42069';
const WRITE_COALESCE_MS = 90;
const HELLO_MS = 5000;
const RETRY_MIN_MS = 1200;
const RETRY_MAX_MS = 10000;

export const PACK_DEFAULTS = {
  installedVersion: null,
  baselineVersion: '1.0.0',
  previousVersion: null,
  canRollback: false,
  repo: null,
  hasUpdate: false,
  isChecking: false,
  latestVersion: null,
  tag: null,
  releaseNotes: '',
  downloadUrl: null,
  isApplying: false,
  progressPercent: 0,
  statusText: '',
  isRefreshing: false,
  lastRefresh: null,
  supported: true
};

/**
* Режимы сцен. mode: 'split' (отдельные источники) | 'layers' (композиты).
* busy — флаг бэкенда, isWorking — локальный флаг ожидания IPC-ответа.
*/
export const COMPOSITE_DEFAULTS = {
  supported: true,
  mode: 'split',
  busy: false,
  exists: false,
  updatedAt: 0,
  layerCount: 0,
  widgetCount: 0,
  scenes: [],
  canvas: { width: 1920, height: 1080 },
  isWorking: false,
  workingAction: null,
  lastResult: null,
  error: null
};

export class Store {
  constructor() {
    this.STORAGE_KEY = 'stream_pack_config';
    this.ACTION_KEY = 'stream_pack_action';
    this.PROTO = PROTOCOL_VERSION;
    this.instanceId = 'launcher-' + Math.random().toString(36).slice(2, 9);
    this.state = {
      isProcessing: false,
      obsStatus: 'disconnected',
      serverOnline: false,
      logs: [],
      logFilter: 'all',
      widgetsManifest: widgetsManifest,
      config: { obsPath: '', twitchChannel: 'ksusha__sher', githubRepo: 'Bagerca/New-vijet-launcher', widgets: {} },
      configRev: 0,
      updateInfo: { hasUpdate: false, isChecking: false, currentVersion: '1.0.0', latestVersion: '1.0.0', releaseNotes: '', downloadUrl: null, isUpdating: false, progressPercent: 0, statusText: '' },
      packInfo: { ...PACK_DEFAULTS },
      compositeInfo: { ...COMPOSITE_DEFAULTS },
      isElectronEnv: typeof window !== 'undefined' && Boolean(window.obsAPI)
    };
    this.listeners = new Set();
    this.actionListeners = new Set();
    this.ws = null;
    this._retry = RETRY_MIN_MS;
    this._timer = null;
    this._helloTimer = null;
    this._wasOnline = false;
    this._serverProto = 1;
    this._pendingOps = {};
    this._writeTimer = null;
    this._lastConfigJson = '';
    this._initializeDefaults();
    this._loadStandaloneConfig();
    this._initWS();
    window.addEventListener('storage', (e) => {
      if (e.key === this.STORAGE_KEY && e.newValue) {
        try { this.syncFromRemote(JSON.parse(e.newValue)); }
        catch (err) { console.warn('[Store] Битый конфиг в storage-событии:', err.message); }
      }
      if (e.key === this.ACTION_KEY && e.newValue) {
        try {
          const d = JSON.parse(e.newValue);
          if (d && d.action) this._dispatch(d.action, d.payload || {});
        } catch (err) { console.warn('[Store] Битое действие в storage-событии:', err.message); }
      }
    });
    window.addEventListener('pagehide', () => this._teardownWS());
    console.log(`[Store] v5.1 готов. Electron: ${this.state.isElectronEnv}, протокол: ${this.PROTO}`);
  }

  /* ------------------------------------------------------------ транспорт */
  _teardownWS() {
    if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      try { old.close(); } catch (e) { /* уже закрыт */ }
    }
  }

  _initWS() {
    this._teardownWS();
    let sock;
    try { sock = new WebSocket(WS_URL); }
    catch (e) {
      console.warn('[Store] WebSocket не создан:', e.message);
      this._schedule();
      return;
    }
    this.ws = sock;
    sock.onopen = () => {
      if (this.ws !== sock) return;
      this._retry = RETRY_MIN_MS;
      if (!this.state.serverOnline) this.setState({ serverOnline: true });
      this._hello();
      if (this._helloTimer) clearInterval(this._helloTimer);
      this._helloTimer = setInterval(() => this._hello(), HELLO_MS);
      if (!this._wasOnline) {
        this._wasOnline = true;
        this.addLog('Связь с локальным сервером установлена.', 'success');
      }
      console.log('[Store] WS открыт, ревизия конфига:', this.state.configRev);
      if (!this.state.configRev) this._requestConfig();
    };
    sock.onmessage = (e) => {
      if (this.ws !== sock) return;
      let msg;
      try { msg = JSON.parse(e.data); }
      catch (err) { console.warn('[Store] Невалидный JSON от сервера, кадр пропущен'); return; }
      try {
        if (msg.event === 'SERVER_HELLO') {
          this._serverProto = Number(msg.protocol) || 1;
          return;
        }
        if (msg.event === 'CONFIG_UPDATED') {
          if (msg.data) this.syncFromRemote(msg.data, msg.rev);
          return;
        }
        if (msg.event === 'CONFIG_PATCH') {
          this.applyRemotePatch(msg.ops, msg.rev);
          return;
        }
        if (msg.event === 'CONFIG_ACK') {
          this._applyAck(msg.ops, msg.rev);
          return;
        }
        if (msg.event === 'WIDGET_ACTION') {
          this._dispatch(msg.action, msg.payload || {});
        }
      } catch (err) {
        console.error('[Store] Ошибка обработки кадра:', err);
      }
    };
    sock.onerror = () => { try { sock.close(); } catch (e) { /* ignore */ } };
    sock.onclose = () => {
      if (this.ws !== sock) return;
      this.ws = null;
      if (this._helloTimer) { clearInterval(this._helloTimer); this._helloTimer = null; }
      if (this.state.serverOnline) this.setState({ serverOnline: false });
      if (this._wasOnline) {
        this._wasOnline = false;
        this.addLog('Связь с локальным сервером потеряна. Переподключение...', 'warn');
      }
      this._schedule();
    };
  }

  _schedule() {
    if (this._timer) clearTimeout(this._timer);
    const jitter = 0.75 + Math.random() * 0.5;
    const delay = Math.round(Math.min(this._retry, RETRY_MAX_MS) * jitter);
    this._timer = setTimeout(() => { this._timer = null; this._initWS(); }, delay);
    this._retry = Math.min(Math.round(this._retry * 1.6), RETRY_MAX_MS);
  }

  _send(obj) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; }
    catch (e) { console.warn('[Store] Отправка кадра не удалась:', e.message); return false; }
  }

  /** Лаунчер регистрируется на шине, чтобы получать патчи (proto 2), а не полный конфиг. */
  _hello() {
    this._send({
      event: 'WIDGET_HELLO',
      widget: 'launcher',
      source: 'preview',
      instanceId: this.instanceId,
      proto: this.PROTO,
      master: false
    });
  }

  _requestConfig() {
    if (this._send({ event: 'CONFIG_REQUEST' })) console.log('[Store] Запрошен полный снимок конфига');
  }

  ensureConnection() {
    if (this.ws && this.ws.readyState === 1) return true;
    this._retry = RETRY_MIN_MS;
    this._initWS();
    return false;
  }

  isServerOnline() { return Boolean(this.ws && this.ws.readyState === 1); }

  _dispatch(action, payload) {
    this.actionListeners.forEach(l => {
      try { l(action, payload); } catch (e) { console.error('[Store] слушатель действия:', e); }
    });
  }

  /* --------------------------------------------------------- конфиг: чтение */
  /** Сигнатура без служебной ревизии: смена rev сама по себе не должна дёргать UI. */
  _sig(config) {
    try { return JSON.stringify({ ...(config || {}), rev: 0 }); }
    catch (e) { return String(Date.now()); }
  }

  _sanitize(widgetsConfig) {
    if (!isPlainObject(widgetsConfig)) return {};
    const s = cloneValue(widgetsConfig);
    this.state.widgetsManifest.forEach(widget => {
      const conf = s[widget.id];
      if (!isPlainObject(conf)) return;
      widget.controls.forEach(control => {
        if (control.type === 'button' || !control.key) return;
        const val = conf[control.key];
        if (val === undefined) return;
        if (control.type === 'checkbox') {
          conf[control.key] = (val === true || String(val).toLowerCase() === 'true');
        } else if (control.type === 'number' || control.type === 'range') {
          const n = Number(val);
          conf[control.key] = Number.isFinite(n) ? n : control.default;
        } else {
          conf[control.key] = String(val);
        }
      });
    });
    return s;
  }

  _initializeDefaults() {
    this.state.widgetsManifest.forEach(widget => {
      if (!isPlainObject(this.state.config.widgets[widget.id])) this.state.config.widgets[widget.id] = {};
      widget.controls.forEach(control => {
        if (control.type === 'button' || !control.key) return;
        if (this.state.config.widgets[widget.id][control.key] === undefined) {
          this.state.config.widgets[widget.id][control.key] = cloneValue(control.default);
        }
      });
    });
  }

  _loadStandaloneConfig() {
    if (!this.state.isElectronEnv) {
      try {
        const saved = localStorage.getItem(this.STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          const merged = mergeConfigs(this.state.config, parsed);
          merged.widgets = this._sanitize(merged.widgets);
          this.state.config = merged;
          this.state.configRev = Number(parsed.rev) || 0;
          console.log('[Store] Локальный конфиг загружен, ревизия:', this.state.configRev);
        }
      } catch (e) {
        console.error('[Store] Локальный конфиг повреждён, стартую с дефолтов:', e);
      }
    }
    this._lastConfigJson = this._sig(this.state.config);
  }

  /* --------------------------------------------------------- конфиг: запись */
  /**
  * Полный снимок отличается от локальной правки наличием корневых служебных полей.
  * Такой снимок применяется как синхронизация и не порождает обратную запись.
  */
  _looksLikeSnapshot(partial) {
    if (!isPlainObject(partial) || !isPlainObject(partial.widgets)) return false;
    return ['twitchChannel', 'obsPath', 'githubRepo', 'version', 'rev']
      .some(key => Object.prototype.hasOwnProperty.call(partial, key));
  }

  /**
  * Локальная правка конфига. На сервер уходит ТОЛЬКО дифф изменённых путей.
  * Полный снимок (например, getConfig при старте) уходит в syncFromRemote.
  */
  async updateConfig(partial) {
    if (!isPlainObject(partial)) {
      console.warn('[Store] updateConfig: вход не объект, игнорирую');
      return;
    }
    if (this._looksLikeSnapshot(partial)) {
      console.log('[Store] На входе полный снимок конфига — применяю как синхронизацию, без записи');
      this.syncFromRemote(partial);
      return;
    }
    try {
      const prev = this.state.config;
      const merged = mergeConfigs(prev, partial);
      if (partial.widgets) merged.widgets = this._sanitize(merged.widgets);
      const ops = diffOps(prev, merged);
      if (countOps(ops) === 0) return;
      this.state.config = merged;
      this._lastConfigJson = this._sig(merged);
      this.notify();
      this._queueOps(ops);
    } catch (e) {
      console.error('[Store] updateConfig упал:', e);
      this.addLog(`Ошибка применения настройки: ${e.message}`, 'error');
    }
  }

  _queueOps(ops) {
    Object.assign(this._pendingOps, ops);
    if (this._writeTimer) clearTimeout(this._writeTimer);
    this._writeTimer = setTimeout(() => {
      this._writeTimer = null;
      this._flushWrites();
    }, WRITE_COALESCE_MS);
  }

  async _flushWrites() {
    const ops = this._pendingOps;
    this._pendingOps = {};
    const snapshot = this.state.config;
    try { localStorage.setItem(this.STORAGE_KEY, JSON.stringify(snapshot)); }
    catch (e) { /* приватный режим / переполнение — не критично */ }
    if (countOps(ops) === 0) return;
    if (this.isServerOnline()) {
      const ok = this._send({ event: 'UPDATE_CONFIG', patch: ops, baseRev: this.state.configRev });
      if (ok) {
        console.log(`[Store] Патч отправлен (${countOps(ops)} ключ(ей)), baseRev=${this.state.configRev}`);
        return;
      }
    }
    if (this.state.isElectronEnv && window.obsAPI && typeof window.obsAPI.saveConfig === 'function') {
      try {
        const res = await window.obsAPI.saveConfig(snapshot);
        if (res && res.status === 'error') throw new Error(res.message || 'отказ IPC');
        if (res && Number.isFinite(Number(res.rev))) this.state.configRev = Number(res.rev);
        console.log('[Store] Конфиг сохранён через IPC (шина недоступна)');
      } catch (err) {
        console.error('[Store] IPC save-config упал:', err);
        this.addLog(`Ошибка сохранения: ${err.message}`, 'error');
      }
      return;
    }
    console.warn('[Store] Нет связи с сервером — правка сохранена только локально');
  }

  /** Полный авторитетный снимок с сервера / IPC / storage. Записи не порождает. */
  syncFromRemote(snapshot, rev) {
    if (!isPlainObject(snapshot)) return;
    try {
      const merged = mergeConfigs(this.state.config, snapshot);
      if (snapshot.widgets) merged.widgets = this._sanitize(merged.widgets);
      const nextRev = Number(snapshot.rev) || Number(rev) || 0;
      if (nextRev > this.state.configRev) this.state.configRev = nextRev;
      const sig = this._sig(merged);
      if (sig === this._lastConfigJson) return;
      this._lastConfigJson = sig;
      this.state.config = merged;
      this.notify();
    } catch (e) {
      console.error('[Store] syncFromRemote упал:', e);
    }
  }

  /** Патч от сервера: только изменённые пути + ревизия. */
  applyRemotePatch(ops, rev) {
    if (!isPlainObject(ops) || countOps(ops) === 0) return;
    const nextRev = Number(rev) || 0;
    if (nextRev && nextRev <= this.state.configRev) return;
    const gap = nextRev > this.state.configRev + 1;
    try {
      const merged = applyOps(this.state.config, ops);
      merged.widgets = this._sanitize(merged.widgets);
      this.state.config = merged;
      this.state.configRev = nextRev || (this.state.configRev + 1);
      this._lastConfigJson = this._sig(merged);
      this.notify();
      if (gap) {
        console.warn(`[Store] Разрыв ревизий: пришла ${nextRev}, локальная была ${this.state.configRev - 1}. Запрашиваю полный снимок.`);
        this._requestConfig();
      }
    } catch (e) {
      console.error('[Store] applyRemotePatch упал:', e);
      this._requestConfig();
    }
  }

  /** Подтверждение нашей записи: сервер присылает нормализованные значения. */
  _applyAck(ops, rev) {
    const nextRev = Number(rev) || 0;
    if (nextRev > this.state.configRev) this.state.configRev = nextRev;
    if (!isPlainObject(ops) || countOps(ops) === 0) return;
    try {
      const merged = applyOps(this.state.config, ops);
      merged.widgets = this._sanitize(merged.widgets);
      const sig = this._sig(merged);
      if (sig === this._lastConfigJson) return;
      this.state.config = merged;
      this._lastConfigJson = sig;
      this.notify();
    } catch (e) {
      console.error('[Store] _applyAck упал:', e);
    }
  }

  getConfigRev() { return this.state.configRev; }

  resetWidgetToDefaults(widgetId) {
    const manifest = this.state.widgetsManifest.find(w => w.id === widgetId);
    if (!manifest) {
      console.warn('[Store] resetWidgetToDefaults: виджет не найден:', widgetId);
      return;
    }
    const conf = {};
    manifest.controls.forEach(c => {
      if (c.type !== 'button' && c.key) conf[c.key] = cloneValue(c.default);
    });
    this.updateConfig({ widgets: { [widgetId]: conf } });
    this.addLog(`Виджет "${manifest.title}" сброшен.`, 'success');
  }

  /* ------------------------------------------------------------- действия */
  broadcastAction(action, payload = {}) {
    let sent = false;
    if (this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(JSON.stringify({ event: 'WIDGET_ACTION', action, payload }));
        sent = true;
      } catch (e) { console.warn('[Store] Действие не отправлено по WS:', e.message); }
    }
    try {
      localStorage.setItem(this.ACTION_KEY, JSON.stringify({ action, payload, _n: Date.now() + Math.random() }));
    } catch (e) { /* ignore */ }
    if (!QUIET_ACTIONS.has(action)) {
      if (sent) this.addLog(`Действие: ${action}`, 'info');
      else this.addLog(`Команда ${action}: сервер недоступен`, 'warn');
    }
    return sent;
  }

  /* -------------------------------------------------------------- прочее */
  addLog(message, type = 'info') {
    const time = new Date().toLocaleTimeString('ru-RU');
    this.setState({ logs: [...this.state.logs, { time, message, type }] });
  }

  clearLogs() { this.setState({ logs: [] }); }

  getState() { return this.state; }

  setState(partial) {
    this.state = { ...this.state, ...partial };
    this.notify();
  }

  setUpdateInfo(info) {
    this.state.updateInfo = { ...this.state.updateInfo, ...(info || {}) };
    this.notify();
  }

  setPackInfo(info) {
    this.state.packInfo = { ...PACK_DEFAULTS, ...this.state.packInfo, ...(info || {}) };
    this.notify();
  }

  setCompositeInfo(info) {
    this.state.compositeInfo = { ...COMPOSITE_DEFAULTS, ...this.state.compositeInfo, ...(info || {}) };
    this.notify();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    this.listeners.forEach(l => {
      try { l(this.state); } catch (e) { console.error('[Store] слушатель:', e); }
    });
  }

  onAction(listener) {
    this.actionListeners.add(listener);
    return () => this.actionListeners.delete(listener);
  }
}

export const store = new Store();