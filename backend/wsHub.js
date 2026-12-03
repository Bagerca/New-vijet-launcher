/* ФАЙЛ: backend/wsHub.js — v7.1
 * ШИНА. Конфиг НЕ пишется напрямую: единственный писатель — configManager,
 * рассылка изменений централизована в serverManager по событию 'change'.
 *
 * НОВОЕ В v7.1:
 *  • broadcastConfigChange: если ops пуст (например, после reload), proto-2 клиенты
 *    получают ПОЛНЫЙ конфиг, а не пустой CONFIG_PATCH. Раньше они молча игнорировали
 *    пустой патч (countOps === 0) и оставались со старым снимком навсегда.
 *
 * СОХРАНЕНО ИЗ v7:
 *  • UPDATE_CONFIG принимает и старый формат {data:{...}}, и новый {patch:{path:value}};
 *  • coalescing правок за 100 мс в один commit (drag слайдера не штормит);
 *  • клиентам с proto>=2 уходит CONFIG_PATCH, остальным — полный конфиг;
 *  • при подключении клиент сразу получает авторитетный конфиг;
 *  • CONFIG_REQUEST — точечный ресинк по запросу;
 *  • ретрансляция WIDGET_ACTION ТЕКСТОВЫМ кадром (OBS не принимает бинарь).
 */
const WebSocket = require('ws');
const schema = require('./config/schema');

const CONFIG_COALESCE_MS = 100;
const PROTO_PATCH = 2;

class WsHub {
  constructor({ server, config, queue, transport, registry, commands, scenes, onRemoteConfig }) {
    this.config = config;
    this.queue = queue;
    this.transport = transport;
    this.registry = registry;
    this.commands = commands;
    this.scenes = scenes || null;
    this.onRemoteConfig = onRemoteConfig;
    this.wss = new WebSocket.Server({ server });
    this.widgets = new Map();
    this._queueTimer = null;
    this._configTimer = null;
    this._pendingWrites = [];
    this._lastRosterJson = '';
    this._lastWidgetJson = '';
    this._bind();
    this._sweepTimer = setInterval(() => { this.registry.sweep(); this._sweepWidgets(); }, 3000);
    this._pingTimer = setInterval(() => this._keepalive(), 15000);
    console.log('[WS] Шина v7.1 поднята: патч-протокол + единый писатель конфига');
  }

  _bind() {
    this.wss.on('connection', (ws, req) => {
      ws.isAlive = true;
      ws.on('pong', () => { ws.isAlive = true; });
      console.log(`[WS] Подключение (${req.socket.remoteAddress}). Клиентов: ${this.wss.clients.size}`);
      this.sendRaw(ws, { event: 'SERVER_HELLO', ts: Date.now(), protocol: schema.protocolVersion() });
      this.sendConfig(ws);
      this.sendRoster(ws);
      this.sendQueue(ws);
      this.sendTransport(ws);
      this.sendWidgetRoster(ws);
      ws.on('message', (message) => this._onMessage(ws, message));
      ws.on('close', () => {
        const info = this.registry.getInfo(ws);
        this.registry.unregister(ws);
        if (this.widgets.delete(ws)) this.broadcastWidgetRoster();
        if (!info) console.log(`[WS] Отключение клиента. Осталось: ${this.wss.clients.size}`);
      });
      ws.on('error', () => {});
    });
  }

  _keepalive() {
    this.wss.clients.forEach(c => {
      if (c.isAlive === false) { try { c.terminate(); } catch (e) {} return; }
      c.isAlive = false;
      try { c.ping(); } catch (e) {}
    });
  }

  sendRaw(client, obj) {
    if (!client || client.readyState !== WebSocket.OPEN) return false;
    try { client.send(JSON.stringify(obj)); return true; }
    catch (e) { console.warn('[WS] send не удался:', e.message); return false; }
  }

  broadcast(obj) {
    const msg = JSON.stringify(obj);
    this.wss.clients.forEach(c => {
      if (c.readyState === WebSocket.OPEN) { try { c.send(msg); } catch (e) {} }
    });
  }

  /* ------------------------------------------------------------ конфиг */
  sendConfig(client) {
    this.sendRaw(client, {
      event: 'CONFIG_UPDATED',
      data: this.config.get(),
      rev: this.config.getRev(),
      ts: Date.now()
    });
  }

  /**
   * Централизованная рассылка изменения конфига. Вызывается из serverManager.
   * Клиенты, которые сами прислали правку, получают только ACK — без эха.
   * Если ops пуст, всем уходит полный снимок: пустой патч клиенты игнорируют.
   */
  broadcastConfigChange({ config, rev, ops, exclude }) {
    const skip = new Set(Array.isArray(exclude) ? exclude : []);
    const ts = Date.now();
    const hasOps = Boolean(ops) && typeof ops === 'object' && Object.keys(ops).length > 0;
    const patchMsg = hasOps ? JSON.stringify({ event: 'CONFIG_PATCH', ops, rev, ts }) : null;
    let fullMsg = null;
    const fullFrame = () => {
      if (fullMsg === null) fullMsg = JSON.stringify({ event: 'CONFIG_UPDATED', data: config, rev, ts });
      return fullMsg;
    };

    this.wss.clients.forEach(c => {
      if (c.readyState !== WebSocket.OPEN) return;
      if (skip.has(c)) {
        this.sendRaw(c, { event: 'CONFIG_ACK', rev, ops: ops || {}, ts });
        return;
      }
      const info = this.widgets.get(c);
      const proto = (info && info.proto) || 1;
      try {
        if (hasOps && proto >= PROTO_PATCH) c.send(patchMsg);
        else c.send(fullFrame());
      } catch (e) { /* сокет закрылся между проверкой и отправкой */ }
    });

    if (!hasOps) console.log('[WS] Изменение без ops — разослан полный снимок конфига');

    if (this.onRemoteConfig) {
      try { this.onRemoteConfig(config, { rev, ops }); }
      catch (e) { console.warn('[WS] onRemoteConfig упал:', e.message); }
    }
  }

  _flushConfigWrites() {
    this._configTimer = null;
    const batch = this._pendingWrites;
    this._pendingWrites = [];
    if (batch.length === 0) return;

    let merged = {};
    const exclude = [];
    let baseRev = null;
    for (const item of batch) {
      if (item.data) merged = schema.merge(merged, item.data);
      if (item.ops) merged = schema.merge(merged, schema.opsToObject(item.ops));
      if (item.ws && !exclude.includes(item.ws)) exclude.push(item.ws);
      if (item.baseRev !== null) baseRev = baseRev === null ? item.baseRev : Math.min(baseRev, item.baseRev);
    }

    try {
      // baseRev носит информационный характер: решение о no-op принимает
      // configManager через diff, а не адаптер по совпадению ревизий.
      this.config.update(merged, { source: 'ws', exclude, baseRev });
      this.broadcastQueue();
    } catch (e) {
      console.error('[WS] Пакет правок конфига не применён:', e.message);
    }
  }

  /* ------------------------------------------------------------ реестры */
  widgetPayload() {
    const list = [];
    this.widgets.forEach(w => list.push({
      widget: w.widget, source: w.source, instanceId: w.instanceId, master: !!w.master
    }));
    list.sort((a, b) => (a.source + a.widget).localeCompare(b.source + b.widget));
    return { widgets: list, ts: Date.now() };
  }

  sendWidgetRoster(client) {
    this.sendRaw(client, { event: 'WIDGET_ACTION', action: 'WIDGET_ROSTER', payload: this.widgetPayload() });
  }

  broadcastWidgetRoster() {
    const payload = this.widgetPayload();
    const json = JSON.stringify(payload.widgets);
    if (json === this._lastWidgetJson) return;
    this._lastWidgetJson = json;
    console.log(`[Widgets] ${payload.widgets.map(w => `${w.widget}:${w.source}`).join(', ') || 'пусто'}`);
    this.broadcast({ event: 'WIDGET_ACTION', action: 'WIDGET_ROSTER', payload });
  }

  _sweepWidgets() {
    const now = Date.now();
    let changed = false;
    this.widgets.forEach((w, ws) => {
      if (now - w.lastSeen > 16000 || ws.readyState !== 1) { this.widgets.delete(ws); changed = true; }
    });
    if (changed) this.broadcastWidgetRoster();
  }

  broadcastRoster(payload) {
    const json = JSON.stringify({ p: payload.players, a: payload.active, pr: payload.preferred });
    if (json === this._lastRosterJson) return;
    this._lastRosterJson = json;
    console.log(`[Players] ${payload.players.map(p => `${p.mode}:${p.instanceId}`).join(', ') || 'пусто'} | активен: ${payload.active || 'нет'}`);
    this.broadcast({ event: 'WIDGET_ACTION', action: 'PLAYER_ROSTER', payload });
  }

  broadcastQueue() {
    if (this._queueTimer) clearTimeout(this._queueTimer);
    this._queueTimer = setTimeout(() => {
      this._queueTimer = null;
      this.broadcast({ event: 'WIDGET_ACTION', action: 'PLAYER_QUEUE_STATE', payload: this.queue.payload() });
      this.broadcastTransport();
    }, 400);
  }

  broadcastTransport() {
    this.broadcast({
      event: 'WIDGET_ACTION', action: 'PLAYER_TRANSPORT',
      payload: { ...this.transport.payload(), uid: this.queue.nowPlaying ? this.queue.nowPlaying.uid : null }
    });
  }

  sendRoster(client) { this.sendRaw(client, { event: 'WIDGET_ACTION', action: 'PLAYER_ROSTER', payload: this.registry.payload() }); }
  sendQueue(client) { this.sendRaw(client, { event: 'WIDGET_ACTION', action: 'PLAYER_QUEUE_STATE', payload: this.queue.payload() }); }

  sendTransport(client) {
    this.sendRaw(client, {
      event: 'WIDGET_ACTION', action: 'PLAYER_TRANSPORT',
      payload: { ...this.transport.payload(), uid: this.queue.nowPlaying ? this.queue.nowPlaying.uid : null }
    });
  }

  sendToMode(mode, action, payload) {
    const ws = this.registry.findWs(mode);
    if (!ws) return false;
    return this.sendRaw(ws, { event: 'WIDGET_ACTION', action, payload });
  }

  sendToActive(action, payload) {
    const mode = this.registry.computeActive();
    if (!mode) return false;
    return this.sendToMode(mode, action, payload);
  }

  clientCount() { return this.wss.clients.size; }

  _validateActiveReport(ws, parsed) {
    const info = this.registry.getInfo(ws);
    if (!info) return null;
    if (this.registry.computeActive() !== info.mode) return null;
    const activeId = this.registry.activeInstanceId();
    if (activeId && parsed.instanceId && parsed.instanceId !== activeId) return null;
    if (!this.queue.nowPlaying) return null;
    if (!parsed.uid || parsed.uid !== this.queue.nowPlaying.uid) return null;
    return info;
  }

  _handleScenes(action, payload) {
    (async () => {
      const isEnsure = action === 'SCENES_ENSURE';
      const resultAction = isEnsure ? 'SCENES_ENSURE_RESULT' : 'SCENES_REFRESH_RESULT';
      let result;
      if (!this.scenes) result = { ok: false, message: 'Менеджер сцен не инициализирован' };
      else result = isEnsure ? await this.scenes.ensure(payload) : await this.scenes.refresh(payload);
      console.log(`[Scenes] ${action} → ${result.ok ? 'ok' : 'fail'}: ${result.message}`);
      this.broadcast({ event: 'WIDGET_ACTION', action: resultAction, payload: { ...result, origin: payload.origin || 'ws', ts: Date.now() } });
    })().catch(e => console.error('[Scenes] Ошибка:', e));
  }

  /* ------------------------------------------------------------ роутинг */
  _onMessage(ws, message) {
    let parsed;
    try { parsed = JSON.parse(message); }
    catch (e) { console.warn('[WS] Невалидный JSON от клиента, кадр пропущен'); return; }

    try {
      if (parsed.event === 'WIDGET_HELLO') {
        const prev = this.widgets.get(ws);
        const entry = {
          widget: String(parsed.widget || 'unknown').toLowerCase(),
          source: parsed.source === 'preview' ? 'preview' : 'obs',
          instanceId: String(parsed.instanceId || '?'),
          master: !!parsed.master,
          proto: Number(parsed.proto) || 1,
          lastSeen: Date.now()
        };
        this.widgets.set(ws, entry);
        const changed = !prev || prev.widget !== entry.widget || prev.source !== entry.source || prev.master !== entry.master;
        if (changed) this.broadcastWidgetRoster();
        else this.sendWidgetRoster(ws);
        return;
      }

      if (parsed.event === 'WIDGET_ROSTER_REQUEST') { this.sendWidgetRoster(ws); return; }
      if (parsed.event === 'CONFIG_REQUEST') { this.sendConfig(ws); return; }

      if (parsed.event === 'PLAYER_REGISTER') {
        const mode = parsed.mode === 'demo' ? 'demo' : 'obs';
        const instanceId = String(parsed.instanceId || 'unknown');
        const res = this.registry.register(ws, mode, instanceId);
        if (res.changed) {
          console.log(`[Players] Регистрация: ${mode} (${instanceId})`);
          if (res.active === mode && res.active === res.previous) {
            if (this.queue.nowPlaying) this.commands.adopt(mode);
            else this.commands.onActiveChanged(mode);
          }
        } else this.sendRoster(ws);
        return;
      }

      if (parsed.event === 'PLAYER_UNREGISTER') { this.registry.unregister(ws); return; }

      if (parsed.event === 'PLAYER_ROSTER_REQUEST' || parsed.event === 'PLAYER_QUEUE_REQUEST') {
        this.sendRoster(ws); this.sendQueue(ws); this.sendTransport(ws); return;
      }

      if (parsed.event === 'PLAYER_SET_ACTIVE') {
        const mode = (parsed.mode === 'demo' || parsed.mode === 'obs') ? parsed.mode : null;
        this.transport.freeze();
        const res = this.registry.setPreferred(mode);
        console.log(`[Players] Источник: ${mode || 'auto'} (эстафета ${this.transport.currentSeconds().toFixed(1)}s)`);
        this.broadcastRoster(this.registry.payload());
        const active = this.registry.computeActive();
        if (active && this.queue.nowPlaying && active === res.previous) this.commands.adopt(active);
        return;
      }

      if (parsed.event === 'PLAYER_TRANSPORT') {
        const info = this.registry.getInfo(ws);
        if (!info || this.registry.computeActive() !== info.mode) return;
        const activeId = this.registry.activeInstanceId();
        if (activeId && parsed.instanceId && parsed.instanceId !== activeId) return;
        const current = this.queue.nowPlaying;
        const hasUid = Object.prototype.hasOwnProperty.call(parsed, 'uid');
        if (current) { if (hasUid && parsed.uid !== current.uid) return; }
        else if (hasUid && parsed.uid) { return; }
        this.transport.report(parsed, info.mode, info.instanceId);
        this.commands.onTransportReport(parsed);
        return;
      }

      if (parsed.event === 'PLAYER_TRACK_ENDED') {
        if (!this._validateActiveReport(ws, parsed)) return;
        this.commands.handleTrackEnded(parsed);
        return;
      }

      if (parsed.event === 'PLAYER_TRACK_ERROR') {
        if (!this._validateActiveReport(ws, parsed)) return;
        this.commands.handleTrackError(parsed);
        return;
      }

      if (parsed.event === 'UPDATE_CONFIG') {
        const ops = schema.isPlainObject(parsed.patch) ? parsed.patch : null;
        const data = schema.isPlainObject(parsed.data) ? parsed.data : null;
        if (!ops && !data) {
          console.warn('[WS] UPDATE_CONFIG без data/patch — пропущен');
          return;
        }
        this._pendingWrites.push({
          ops, data, ws,
          baseRev: Number.isFinite(Number(parsed.baseRev)) ? Number(parsed.baseRev) : null
        });
        if (this._configTimer) clearTimeout(this._configTimer);
        this._configTimer = setTimeout(() => this._flushConfigWrites(), CONFIG_COALESCE_MS);
        return;
      }

      if (parsed.event === 'WIDGET_ACTION') {
        const action = this.commands.normalize(parsed.action);
        const payload = parsed.payload || {};

        if (action === 'REQUEST_PLAYER_SYNC' || action === 'REQUEST_SYNC_STATE') {
          this.sendQueue(ws); this.sendTransport(ws); this.sendRoster(ws); return;
        }
        if (action === 'WIDGET_ROSTER_REQUEST') { this.sendWidgetRoster(ws); return; }
        if (action === 'SCENES_REFRESH' || action === 'SCENES_ENSURE') { this._handleScenes(action, payload); return; }

        if (action === 'ALERTS_EMIT') {
          const body = { ...payload, target: 'all', emitId: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
          console.log(`[Alerts] Инъекция ${body.type} от ${body.user}`);
          this.broadcast({ event: 'WIDGET_ACTION', action: 'ALERTS_EMIT', payload: body });
          return;
        }

        if (this.commands.isPlayerCommand(action)) {
          if (!this.config.isEnabled() && action !== 'PLAYER_STOP' && action !== 'PLAYER_MUTE') {
            if (payload.cmdId) {
              this.sendRaw(ws, { event: 'WIDGET_ACTION', action: 'PLAYER_ACK', payload: { cmdId: payload.cmdId, action, ok: false, message: 'Плеер выключен в настройках' } });
            }
            return;
          }
          const result = this.commands.handle(action, payload);
          if (action !== 'PLAYER_SEEK') console.log(`[Cmd] ${action} → ${result.ok ? 'ok' : 'fail'}: ${result.message}`);
          if (payload.cmdId) {
            this.sendRaw(ws, { event: 'WIDGET_ACTION', action: 'PLAYER_ACK', payload: { cmdId: payload.cmdId, action, ok: result.ok, message: result.message } });
          }
          return;
        }

        // Ретрансляция ТЕКСТОМ: Buffer ушёл бы бинарным кадром, и OBS молча игнорировал бы команду.
        const text = typeof message === 'string' ? message : message.toString('utf8');
        this.wss.clients.forEach(c => {
          if (c !== ws && c.readyState === WebSocket.OPEN) { try { c.send(text); } catch (e) {} }
        });
      }
    } catch (e) {
      console.error('[WS] Ошибка обработки сообщения:', e.message);
    }
  }
}

module.exports = WsHub;