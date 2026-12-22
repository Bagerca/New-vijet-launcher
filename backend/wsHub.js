// ФАЙЛ: backend/wsHub.js
/* ФАЙЛ: backend/wsHub.js — v11 (гарантированная доставка состояния сцены)
* ШИНА. Конфиг НЕ пишется напрямую: единственный писатель — configManager,
* рассылка изменений централизована в serverManager по событию 'change'.
*
* НОВОЕ В v11 — ЗАКРЫТИЕ ДЫРЫ, ВНЕСЁННОЙ D1:
*   Наблюдатель сцены публикует состояние ТОЛЬКО при изменении (это правильно:
*   рассылка 15 раз в минуту была регрессией). Но у строгого дедупа есть
*   побочный эффект: свежезагруженная страница не узнаёт активную сцену,
*   пока стример не переключит сцену вручную. После «Перезагрузить сцены»
*   все 17 страниц могли остаться бодрствовать на неактивной сцене.
*
*   Решение — адресная доставка, независимая от дедупа рассылок:
*     1. при подключении сокета (было в v10);
*     2. при ПЕРВОЙ регистрации WIDGET_HELLO (новое) — страховка на случай,
*        когда страница ещё не была готова обработать кадр на подключении.
*   Повторные hello (каждые 5 с) состояние НЕ запрашивают: иначе мы бы
*   создали новый шторм — 19 клиентов × 12 раз/мин = 228 доставок в минуту.
*   Итого 2 адресных кадра на подключение вместо бесконечной рассылки.
*
* СОХРАНЕНО ИЗ v9: адресная маршрутизация через backend/routing.js.
* СОХРАНЕНО ИЗ v8.2: атрибуция исходящих доставок.
* СОХРАНЕНО ИЗ v8: системные команды модераторов, arm, кулдауны, NOTICE_COLORS.
* СОХРАНЕНО ИЗ v7.1: broadcastConfigChange, UPDATE_CONFIG {data|patch},
* coalescing 100 мс, CONFIG_REQUEST, реестры, ретрансляция WIDGET_ACTION текстом.
*/
const WebSocket = require('ws');
const schema = require('./config/schema');
const metrics = require('./metrics');
const routing = require('./routing');

const CONFIG_COALESCE_MS = 100;
const PROTO_PATCH = 2;
const SYSTEM_COMMANDS = new Set(['!refresh', '!packcheck', '!packupdate', '!packrollback']);
const PACK_CONFIRM_TTL_MS = 60000;
const PACK_OP_COOLDOWN_MS = 30000;
const PACK_CHECK_COOLDOWN_MS = 10000;
const NOTICE_COLORS = { info: '#00e5ff', success: '#00ff66', warn: '#f59e0b', error: '#ff0050' };

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Метка кадра для атрибуции доставок: действие важнее события. */
function frameLabel(obj) {
  if (!obj || typeof obj !== 'object') return 'UNKNOWN';
  return String(obj.action || obj.event || 'UNKNOWN');
}

class WsHub {
  constructor({ server, config, queue, transport, registry, commands, scenes, pack, onRemoteConfig, sceneState }) {
    this.config = config;
    this.queue = queue;
    this.transport = transport;
    this.registry = registry;
    this.commands = commands;
    this.scenes = scenes || null;
    this.pack = pack || null;
    this.onRemoteConfig = onRemoteConfig;
    this.sceneState = typeof sceneState === 'function' ? sceneState : null;
    this.wss = new WebSocket.Server({ server });
    this.widgets = new Map();
    this._queueTimer = null;
    this._configTimer = null;
    this._pendingWrites = [];
    this._lastRosterJson = '';
    this._lastWidgetJson = '';
    this._packPending = null;
    this._packBusy = false;
    this._lastPackOpAt = 0;
    this._lastPackCheckAt = 0;
    this._sceneSent = 0;
    this._bind();
    this._sweepTimer = setInterval(() => { this.registry.sweep(); this._sweepWidgets(); }, 3000);
    this._pingTimer = setInterval(() => this._keepalive(), 15000);
    console.log('[WS] Шина v11 поднята: адресная маршрутизация + гарантированное состояние сцены + патч-протокол');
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
      this.sendSceneState(ws, 'connect');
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

  /**
  * Право клиента на кадр этой аудитории.
  * Кадр скрывается только у ДОСТОВЕРНО известного OBS-виджета: неопознанный
  * сокет (мобильная панель, ещё не поздоровшийся дашборд) получает всё.
  */
  _accepts(client, audience) {
    if (audience === routing.AUDIENCE.ALL) return true;
    try {
      return routing.accepts({
        info: this.widgets.get(client) || null,
        isPlayer: Boolean(this.registry.getInfo(client))
      }, audience);
    } catch (e) {
      console.warn('[WS] Маршрут не определён, отправляю всем:', e.message);
      return true;
    }
  }

  sendRaw(client, obj) {
    if (!client || client.readyState !== WebSocket.OPEN) return false;
    try {
      const msg = JSON.stringify(obj);
      client.send(msg);
      metrics.outbound(1, msg.length, frameLabel(obj));
      return true;
    } catch (e) { console.warn('[WS] send не удался:', e.message); return false; }
  }

  /** Рассылка с учётом реестра маршрутов. Неизвестное действие → всем. */
  broadcast(obj) {
    const msg = JSON.stringify(obj);
    const label = frameLabel(obj);
    const audience = routing.audienceFor(obj && obj.action);
    metrics.broadcastCalled();
    let delivered = 0;
    this.wss.clients.forEach(c => {
      if (c.readyState !== WebSocket.OPEN) return;
      if (!this._accepts(c, audience)) return;
      try { c.send(msg); delivered++; } catch (e) {}
    });
    metrics.outbound(delivered, msg.length, label);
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
  * Маршрутизация здесь НЕ применяется: конфиг обязан доехать до всех.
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
        if (hasOps && proto >= PROTO_PATCH) {
          c.send(patchMsg);
          metrics.outbound(1, patchMsg.length, 'CONFIG_PATCH');
        } else {
          const frame = fullFrame();
          c.send(frame);
          metrics.outbound(1, frame.length, 'CONFIG_UPDATED');
        }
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
      metrics.configWrite();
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

  /**
  * Адресная доставка состояния сцены. НЕ зависит от дедупа наблюдателя:
  * вызывается на подключении и на первой регистрации, поэтому страница,
  * загруженная после «Перезагрузить сцены», узнаёт сцену сразу.
  * @param {string} reason — для журнала: 'connect' | 'hello'
  */
  sendSceneState(client, reason = 'connect') {
    if (!this.sceneState) return false;
    let payload;
    try { payload = this.sceneState(); }
    catch (e) { return false; }
    if (!payload) return false;
    const ok = this.sendRaw(client, { event: 'WIDGET_ACTION', action: 'SCENE_ACTIVE', payload });
    if (ok) {
      this._sceneSent++;
      const info = this.widgets.get(client);
      const who = info ? `${info.widget}:${info.source}` : 'новый клиент';
      const count = Array.isArray(payload.widgets) ? payload.widgets.length : 'неизвестно';
      console.log(`[WS] Состояние сцены → ${who} (${reason}): «${payload.scene || '—'}», виджетов ${count}`);
    }
    return ok;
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

  /* ------------------------------------------- системные команды модераторов */

  /** Ответ модеру: приоритетная строка тикера на экране + журнал лаунчера. */
  _notice(text, level = 'info', badge = 'СИСТЕМА') {
    const safeLevel = NOTICE_COLORS[level] ? level : 'info';
    console.log(`[System:${safeLevel}] ${text}`);
    this.broadcast({ event: 'WIDGET_ACTION', action: 'TICKER_CUSTOM', payload: { msg: esc(text), badge, color: NOTICE_COLORS[safeLevel] } });
    this.broadcast({ event: 'WIDGET_ACTION', action: 'SYSTEM_NOTICE', payload: { text, level: safeLevel, badge, ts: Date.now() } });
  }

  _isModPayload(payload) {
    const tags = (payload && payload.tags) || {};
    const badges = tags.badges || {};
    return tags.mod === true || badges.broadcaster === '1' || badges.broadcaster === 1;
  }

  _packCooldownNotice() {
    const since = Date.now() - this._lastPackOpAt;
    if (since < PACK_OP_COOLDOWN_MS) {
      this._notice(`Операция с паком: подождите ${Math.ceil((PACK_OP_COOLDOWN_MS - since) / 1000)} с`, 'warn', 'ОБНОВЛЕНИЕ');
      return true;
    }
    return false;
  }

  async _packCheckAndArm(user) {
    if (!this.pack) { this._notice('Менеджер пака сцен недоступен', 'error', 'ОБНОВЛЕНИЕ'); return; }
    const since = Date.now() - this._lastPackCheckAt;
    if (since < PACK_CHECK_COOLDOWN_MS) {
      this._notice(`Проверка пака: подождите ${Math.ceil((PACK_CHECK_COOLDOWN_MS - since) / 1000)} с`, 'warn', 'ОБНОВЛЕНИЕ');
      return;
    }
    this._lastPackCheckAt = Date.now();
    try {
      const info = await this.pack.check();
      this.broadcast({ event: 'WIDGET_ACTION', action: 'PACK_CHECK_RESULT', payload: { ...info, origin: 'chat', user, ts: Date.now() } });
      if (info.error) {
        this._notice(`Проверка пака: ${info.error}`, 'warn', 'ОБНОВЛЕНИЕ');
      } else if (info.hasUpdate) {
        this._packPending = {
          version: info.latestVersion, tag: info.tag, downloadUrl: info.downloadUrl,
          expires: Date.now() + PACK_CONFIRM_TTL_MS, user
        };
        this._notice(`Доступен пак сцен v${info.latestVersion}. Подтвердите: !packupdate confirm (60 с)`, 'info', 'ОБНОВЛЕНИЕ');
      } else {
        this._notice(`Пак сцен актуален (${info.currentVersion ? 'v' + info.currentVersion : 'встроенный'})`, 'success', 'ОБНОВЛЕНИЕ');
      }
    } catch (e) {
      this._notice(`Проверка пака не удалась: ${e.message}`, 'error', 'ОБНОВЛЕНИЕ');
    }
  }

  async _handleSystemCommand(payload) {
    const cmd = String((payload && payload.cmd) || '').toLowerCase();
    const args = Array.isArray(payload && payload.args) ? payload.args.map(String) : [];
    const user = (payload && payload.user) || 'модератор';
    if (!SYSTEM_COMMANDS.has(cmd)) return;
    if (!this._isModPayload(payload)) {
      console.warn(`[System] ${cmd} от ${user} отклонена: нет прав модератора`);
      return;
    }
    console.log(`[System] ${cmd} ${args.join(' ')} от ${user}`);

    if (cmd === '!refresh') {
      const widgets = args.length ? args : 'all';
      let result;
      try {
        result = this.scenes
          ? await this.scenes.refresh({ widgets, origin: `chat:${user}` })
          : { ok: false, message: 'Менеджер сцен не инициализирован' };
      } catch (e) { result = { ok: false, message: e.message }; }
      this.broadcast({ event: 'WIDGET_ACTION', action: 'SCENES_REFRESH_RESULT', payload: { ...result, origin: `chat:${user}`, ts: Date.now() } });
      this._notice(result.message || (result.ok ? 'Сцены перезагружены' : 'Перезагрузка не выполнена'), result.ok ? 'success' : 'warn', 'СЦЕНЫ');
      return;
    }

    if (cmd === '!packcheck') {
      await this._packCheckAndArm(user);
      return;
    }

    if (cmd === '!packupdate') {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'cancel') {
        this._packPending = null;
        this._notice('Обновление пака отменено', 'info', 'ОБНОВЛЕНИЕ');
        return;
      }
      if (sub === 'confirm' || sub === 'yes') {
        const pending = this._packPending;
        if (!pending || Date.now() > pending.expires) {
          this._packPending = null;
          this._notice('Нет ожидающего обновления. Сначала !packupdate', 'warn', 'ОБНОВЛЕНИЕ');
          return;
        }
        if (this._packBusy) { this._notice('Операция с паком уже выполняется', 'warn', 'ОБНОВЛЕНИЕ'); return; }
        if (this._packCooldownNotice()) return;
        this._packPending = null;
        this._packBusy = true;
        this._lastPackOpAt = Date.now();
        this._notice(`Устанавливаю пак сцен v${pending.version}… (${user})`, 'info', 'ОБНОВЛЕНИЕ');
        try {
          const result = await this.pack.apply(
            { downloadUrl: pending.downloadUrl, tag: pending.tag, version: pending.version },
            (status) => this.broadcast({ event: 'WIDGET_ACTION', action: 'PACK_PROGRESS', payload: { ...status, origin: 'chat', ts: Date.now() } })
          );
          if (result && result.success) {
            this._notice(`Пак сцен v${result.version} установлен. Сцены перезагружаются, плеер не тронут`, 'success', 'ОБНОВЛЕНИЕ');
          } else {
            this._notice(`Ошибка пака: ${(result && result.error) || 'неизвестно'}`, 'error', 'ОБНОВЛЕНИЕ');
          }
        } catch (e) {
          this._notice(`Ошибка пака: ${e.message}`, 'error', 'ОБНОВЛЕНИЕ');
        } finally {
          this._packBusy = false;
        }
        return;
      }
      await this._packCheckAndArm(user);
      return;
    }

    if (cmd === '!packrollback') {
      if (!this.pack) { this._notice('Менеджер пака сцен недоступен', 'error', 'ОБНОВЛЕНИЕ'); return; }
      if (this._packBusy) { this._notice('Операция с паком уже выполняется', 'warn', 'ОБНОВЛЕНИЕ'); return; }
      if (this._packCooldownNotice()) return;
      this._packBusy = true;
      this._lastPackOpAt = Date.now();
      try {
        const result = await this.pack.rollback();
        if (result && result.success) {
          this._notice(`Откат пака → v${result.version}. Сцены перезагружаются`, 'success', 'ОБНОВЛЕНИЕ');
        } else {
          this._notice(`Откат не выполнен: ${(result && result.error) || 'нет предыдущего пака'}`, 'warn', 'ОБНОВЛЕНИЕ');
        }
      } catch (e) {
        this._notice(`Откат не выполнен: ${e.message}`, 'error', 'ОБНОВЛЕНИЕ');
      } finally {
        this._packBusy = false;
      }
    }
  }

  /* ------------------------------------------------------------ роутинг */

  _onMessage(ws, message) {
    const rawSize = typeof message === 'string' ? message.length : (message && message.length) || 0;
    let parsed;
    try { parsed = JSON.parse(message); }
    catch (e) {
      metrics.malformed();
      console.warn('[WS] Невалидный JSON от клиента, кадр пропущен');
      return;
    }

    // Наблюдение: считаем ДО маршрутизации, чтобы метрика не зависела от ветки обработки.
    try {
      const info = this.widgets.get(ws);
      metrics.inbound({
        event: parsed && parsed.event,
        action: parsed && parsed.event === 'WIDGET_ACTION' ? parsed.action : null,
        widget: info ? info.widget : null,
        bytes: rawSize
      });
    } catch (e) { /* метрики не влияют на обработку */ }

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
        // Первая регистрация: страховка доставки состояния сцены. Повторные
        // hello (каждые 5 с) её НЕ запрашивают — иначе получим новый шторм.
        if (!prev) this.sendSceneState(ws, 'hello');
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

        // Системные команды модераторов исполняются сервером и НЕ ретранслируются:
        // иначе 18 страниц виджетов продублировали бы команду по шине.
        if (action === 'CHAT_COMMAND' && SYSTEM_COMMANDS.has(String(payload.cmd || '').toLowerCase())) {
          this._handleSystemCommand(payload).catch(e => console.error('[System] Команда не выполнена:', e));
          return;
        }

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
        // Аудиторию решает реестр маршрутов: телеметрия не будит процессы OBS.
        const text = typeof message === 'string' ? message : message.toString('utf8');
        const audience = routing.audienceFor(action);
        let delivered = 0;
        this.wss.clients.forEach(c => {
          if (c === ws || c.readyState !== WebSocket.OPEN) return;
          if (!this._accepts(c, audience)) return;
          try { c.send(text); delivered++; } catch (e) {}
        });
        metrics.outbound(delivered, text.length, action || 'WIDGET_ACTION');
      }
    } catch (e) {
      console.error('[WS] Ошибка обработки сообщения:', e.message);
    }
  }
}

module.exports = WsHub;