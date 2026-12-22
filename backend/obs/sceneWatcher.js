// ФАЙЛ: backend/obs/sceneWatcher.js
/* ФАЙЛ: backend/obs/sceneWatcher.js — v2
* НАБЛЮДАТЕЛЬ АКТИВНОЙ СЦЕНЫ (read-only). Источник правды для «сна» виджетов.
*
* ЗАЧЕМ ОТДЕЛЬНЫЙ СОКЕТ (сохранено из v1):
*   backend/obs/connection.js — ЕДИНСТВЕННЫЙ сокет ОПЕРАЦИЙ под мьютексом
*   («connect → работа → disconnect»). Постоянная подписка на события в эту
*   модель не помещается: она держала бы лок вечно. Здесь ВТОРОЙ сокет,
*   чисто наблюдательный: только читает и слушает, ничего не меняет.
*
* ЧТО ИСПРАВЛЕНО ПРОТИВ v1 — РЕГРЕССИЯ «SCENE_ACTIVE 285 доставок/мин»:
*   Активная сцена меняется несколько раз в час, а рассылка уходила ~15 раз
*   в минуту. Причина — не одна: v1 публиковала состояние по четырём
*   независимым путям, каждый из которых умел «дребезжать».
*
*   1. ПОВТОРНЫЙ connect(). Guardia не было: если _connect() вызывался на
*      живом сокете, connect() отклонялся, catch публиковал unknown и
*      планировал reconnect — самоподдерживающийся цикл. Теперь connecting /
*      connected guards, а retryTimer сбрасывается на Identified.
*
*   2. МГНОВЕННЫЙ unknown. Любой обрыв сразу публиковал «сцена неизвестна»
*      И СБРАСЫВАЛ lastSig, поэтому следующая публикация ok проходила всегда,
*      даже если сцена та же. Теперь grace-период: короткое переподключение
*      не публикуется вообще и сигнатуру не трогает.
*
*   3. РАЗОВЫЙ СБОЙ ЧТЕНИЯ. Ошибка GetSceneItemList сразу давала unknown,
*      следующий успешный refresh — ok, и получался флап. Теперь терпимость
*      к трём сбоям подряд с backoff; последнее известное состояние держится.
*
*   4. ЕДИНАЯ ГРАНИЦА ПУБЛИКАЦИИ. Все пути идут через _publish() с
*      СЕМАНТИЧЕСКОЙ сигнатурой [scene, widgets, layers, ok]. Одинаковое
*      состояние не рассылается дважды, независимо от причины. Служебные
*      причины дополнительно ограничены минимальным интервалом; смена сцены
*      проходит без задержки — сон обязан сниматься promptly.
*
*  _truth не подавляется_: если сцена действительно меняется, виджеты узнают
*   об этом сразу. При аномальной частоте модуль гасит ИСТОЧНИК (сверку и
*   служебные refresh), а не правду, и один раз пишет ошибку в журнал.
*
* ДИАГНОСТИКА: state().diag содержит publishes / suppressed / byReason /
* reconnects / readErrors. Попадает в /api/ping → scene автоматически.
* Это отвечает на вопрос «кто шумел» цифрой, а не догадкой.
*
* НАДЁЖНОСТЬ: модуль никогда не бросает. Нет OBS → backoff-переподключение,
* через grace — состояние ok:false («неизвестно»), виджеты НЕ спят.
* Погасший оверлей хуже лишнего CPU.
*/
const OBSWebSocket = require('obs-websocket-js').default;
const EventEmitter = require('events');
const { OBS_URL } = require('./connection');
const layout = require('./layout');
const composite = require('./composite');

const RETRY_MIN_MS = 3000;
const RETRY_MAX_MS = 30000;
const REFRESH_DEBOUNCE_MS = 250;
const REFRESH_MIN_GAP_MS = 2000;      // для служебных причин, НЕ для смены сцены
const REFRESH_GAP_MAX_MS = 30000;
const RECONCILE_MS = 30000;
const UNKNOWN_GRACE_MS = 5000;        // короткое переподключение не публикуем
const READ_FAIL_TOLERANCE = 3;
const CHURN_WINDOW_MS = 60000;
const CHURN_LIMIT = 20;               // больше 20 публикаций/мин — аномалия
const LOG = '[SceneWatcher]';

function unknownState() {
  return { scene: null, widgets: null, layers: false, ok: false };
}

class SceneWatcher extends EventEmitter {
  constructor() {
    super();
    this.obs = new OBSWebSocket();
    this.started = false;
    this.connected = false;
    this.connecting = false;

    this.retry = RETRY_MIN_MS;
    this.retryTimer = null;
    this.refreshTimer = null;
    this.refreshLastAt = 0;
    this.refreshGap = REFRESH_MIN_GAP_MS;
    this.reconcileTimer = null;
    this.unknownTimer = null;

    this.currentScene = null;
    this.lastSig = '';
    this.failStreak = 0;
    this.warned = false;
    this.churn = [];
    this.churnWarned = false;
    this._bound = false;

    this.snapshot = { ...unknownState(), ts: Date.now() };
    this.diag = this._emptyDiag();
  }

  _emptyDiag() {
    return {
      publishes: 0,
      suppressed: 0,
      byReason: {},
      lastReason: null,
      lastChangeAt: 0,
      reconnects: 0,
      refreshes: 0,
      readErrors: 0,
      churnBackoff: false
    };
  }

  /** Снимок для /api/ping и для рассылки SCENE_ACTIVE. */
  state() {
    return {
      ...this.snapshot,
      diag: {
        ...this.diag,
        byReason: { ...this.diag.byReason },
        refreshGapMs: this.refreshGap
      }
    };
  }

  /** Семантическая сигнатура: только то, что влияет на решение виджета. */
  _sigOf(s) {
    return JSON.stringify([s.scene || null, s.widgets || null, Boolean(s.layers), Boolean(s.ok)]);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.diag = this._emptyDiag();
    this.churn = [];
    this.churnWarned = false;
    this.refreshGap = REFRESH_MIN_GAP_MS;
    this._bind();

    this.reconcileTimer = setInterval(() => {
      if (this.connected && this.currentScene) this._scheduleRefresh('reconcile');
    }, RECONCILE_MS);
    if (this.reconcileTimer.unref) this.reconcileTimer.unref();

    console.log(`${LOG} v2 запущен: read-only сокет, единая граница публикации, grace ${UNKNOWN_GRACE_MS} мс, мьютекс операций не занимает`);
    this._connect();
  }

  stop() {
    this.started = false;
    this._clearTimer('retryTimer');
    this._clearTimer('refreshTimer');
    this._clearTimer('unknownTimer');
    if (this.reconcileTimer) { clearInterval(this.reconcileTimer); this.reconcileTimer = null; }
    try { this.obs.disconnect(); } catch (e) { /* уже закрыт */ }
    this.connected = false;
    this.connecting = false;
  }

  _clearTimer(name) {
    if (this[name]) { clearTimeout(this[name]); this[name] = null; }
  }

  /* ------------------------------------------------------------- события */

  _bind() {
    if (this._bound) return;
    this._bound = true;

    this.obs.on('ConnectionOpened', () => {
      this.connecting = false;
      this.warned = false;
    });

    this.obs.on('ConnectionClosed', () => {
      const was = this.connected;
      this.connected = false;
      this.connecting = false;
      this.diag.reconnects++;
      if (was) console.warn(`${LOG} связь с OBS потеряна — жду ${UNKNOWN_GRACE_MS} мс перед публикацией «неизвестно»`);
      // Не публикуем сразу: короткое переподключение не должно будить виджеты.
      this._scheduleUnknown('closed');
      this._schedule();
    });

    this.obs.on('ConnectionError', () => { /* обработает ConnectionClosed */ });

    this.obs.on('Identified', async () => {
      this.connecting = false;
      this.connected = true;
      this.retry = RETRY_MIN_MS;
      // Обязательный сброс: иначе отложенный retry ударит по живому сокету.
      this._clearTimer('retryTimer');
      this._clearTimer('unknownTimer');
      this.failStreak = 0;
      console.log(`${LOG} OBS на связи, читаю активную сцену`);
      try {
        const list = await this.obs.call('GetSceneList');
        this.currentScene = (list && list.currentProgramSceneName) || null;
      } catch (e) {
        console.warn(`${LOG} GetSceneList не удался:`, e.message);
      }
      this._scheduleRefresh('identify');
    });

    this.obs.on('CurrentProgramSceneChanged', (data) => {
      const name = (data && data.sceneName) || null;
      if (name === this.currentScene) return;
      this.currentScene = name;
      console.log(`${LOG} активная сцена → «${name || 'неизвестно'}»`);
      // Смена сцены — без искусственной задержки: сон обязан сняться promptly.
      this._scheduleRefresh('scene');
    });

    // Стример щёлкает «глаз» у источника — состав сцены меняется без смены сцены.
    this.obs.on('SceneItemEnableStateChanged', (data) => {
      if (!data || data.sceneName !== this.currentScene) return;
      this._scheduleRefresh('enable');
    });

    this.obs.on('SceneCreated', (data) => {
      if (data && data.sceneName === this.currentScene) this._scheduleRefresh('scenes');
    });

    this.obs.on('SceneRemoved', (data) => {
      if (data && data.sceneName === this.currentScene) this._scheduleRefresh('scenes');
    });

    this.obs.on('SceneNameChanged', (data) => {
      if (!data) return;
      if (data.oldSceneName === this.currentScene) {
        this.currentScene = data.sceneName || null;
        this._scheduleRefresh('scene');
      }
    });
  }

  /* --------------------------------------------------------- переподключение */

  _schedule() {
    if (!this.started || this.retryTimer) return;
    const jitter = 0.75 + Math.random() * 0.5;
    const delay = Math.round(Math.min(this.retry, RETRY_MAX_MS) * jitter);
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this._connect(); }, delay);
    this.retry = Math.min(Math.round(this.retry * 1.6), RETRY_MAX_MS);
  }

  async _connect() {
    // GUARD: повторный connect на живом/подключающемся сокете — главный
    // самоподдерживающийся цикл v1. Здесь он невозможен.
    if (!this.started || this.connecting || this.connected) return;
    this.connecting = true;
    try {
      await this.obs.connect(OBS_URL, undefined, { rpcVersion: 1 });
    } catch (e) {
      this.connecting = false;
      if (!this.warned) {
        this.warned = true;
        console.warn(`${LOG} OBS недоступен (${e.message}). Это нормально вне эфира: виджеты работают без «сна». Повторяю с backoff.`);
      }
      this._scheduleUnknown('connect-fail');
      this._schedule();
    }
  }

  /* ------------------------------------------------- отложенное «неизвестно» */

  _scheduleUnknown(reason) {
    if (this.unknownTimer) return;
    this.unknownTimer = setTimeout(() => {
      this.unknownTimer = null;
      // За grace-период связь могла вернуться — тогда публиковать нечего.
      if (this.connected && this.currentScene) return;
      this._publish(unknownState(), reason);
    }, UNKNOWN_GRACE_MS);
  }

  /* -------------------------------------------------------------- обновление */

  _scheduleRefresh(reason, delayOverride) {
    this._clearTimer('refreshTimer');
    let wait = REFRESH_DEBOUNCE_MS;
    if (typeof delayOverride === 'number') {
      wait = Math.max(REFRESH_DEBOUNCE_MS, delayOverride);
    } else if (reason !== 'scene') {
      const since = Date.now() - this.refreshLastAt;
      wait = Math.max(REFRESH_DEBOUNCE_MS, this.refreshGap - since);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this._refresh(reason).catch(e => console.warn(`${LOG} обновление состава сцены упало:`, e.message));
    }, wait);
  }

  /** Состав активной сцены в терминах id виджетов. */
  async _collectWidgets(sceneName) {
    let layersMode = false;
    try { layersMode = composite.isLayersMode(); } catch (e) { /* считаем split */ }

    if (layersMode) {
      const state = composite.readState();
      const sc = (state.scenes || {})[sceneName];
      const ids = new Set();
      for (const layer of ((sc && sc.layers) || [])) {
        for (const item of (layer.items || [])) {
          if (item && item.id && item.enabled !== false) ids.add(String(item.id).toLowerCase());
        }
      }
      if (ids.size > 0) ids.add('composite');
      return { ids: [...ids], layers: true };
    }

    if (!layout.isReady()) return { ids: null, layers: false };

    const res = await this.obs.call('GetSceneItemList', { sceneName });
    const items = (res && res.sceneItems) || [];
    const ids = new Set();
    for (const item of items) {
      if (!item || item.sceneItemEnabled === false) continue;
      const name = String(item.sourceName || '');
      if (layout.isLayerName(name)) { ids.add('composite'); continue; }
      const id = layout.widgetIdByName(name);
      if (id) ids.add(String(id).toLowerCase());
    }
    return { ids: [...ids], layers: false };
  }

  async _refresh(reason) {
    this.refreshLastAt = Date.now();
    this.diag.refreshes++;

    if (!this.connected || !this.currentScene) { this._scheduleUnknown('no-scene'); return; }
    const sceneName = this.currentScene;

    let collected;
    try {
      collected = await this._collectWidgets(sceneName);
    } catch (e) {
      this.failStreak++;
      this.diag.readErrors++;
      console.warn(`${LOG} состав сцены «${sceneName}» не прочитан (${this.failStreak}/${READ_FAIL_TOLERANCE}):`, e.message);
      // Разовый сбой НЕ меняет состояние: держим последнее известное.
      if (this.failStreak >= READ_FAIL_TOLERANCE) this._scheduleUnknown('read-fail');
      else this._scheduleRefresh('read-retry', Math.min(REFRESH_GAP_MAX_MS, REFRESH_MIN_GAP_MS * this.failStreak));
      return;
    }

    // Сцена могла смениться, пока мы ждали ответ OBS.
    if (sceneName !== this.currentScene) return;
    this.failStreak = 0;

    const widgets = Array.isArray(collected.ids)
      ? [...new Set(collected.ids)].sort()
      : null;

    this._publish({
      scene: sceneName,
      widgets,
      layers: Boolean(collected.layers),
      ok: true
    }, reason);
  }

  /* ------------------------------------------- ЕДИНАЯ ГРАНИЦА ПУБЛИКАЦИИ */

  /**
  * Единственное место, откуда состояние уходит наружу.
  * Одинаковая семантика не рассылается дважды — независимо от причины.
  * @returns {boolean} была ли публикация
  */
  _publish(next, reason) {
    const sig = this._sigOf(next);
    if (sig === this.lastSig) {
      this.diag.suppressed++;
      return false;
    }

    const now = Date.now();
    this.churn = this.churn.filter(t => now - t < CHURN_WINDOW_MS);
    if (this.churn.length >= CHURN_LIMIT) {
      // Правду не подавляем — гасим ИСТОЧНИК: сверку и служебные refresh.
      this._backoff(reason);
    }
    this.churn.push(now);

    this.lastSig = sig;
    this.snapshot = { ...next, ts: now };
    this.diag.publishes++;
    this.diag.byReason[reason] = (this.diag.byReason[reason] || 0) + 1;
    this.diag.lastReason = reason;
    this.diag.lastChangeAt = now;

    if (next.ok) {
      const count = next.widgets ? next.widgets.length : 'неизвестно';
      console.log(`${LOG} «${next.scene}»${next.layers ? ' [слои]' : ''}: активных виджетов ${count} · причина: ${reason}`);
    } else {
      console.warn(`${LOG} сцена неизвестна (${reason}) — виджеты не спят`);
    }

    this.emit('change', this.state());
    return true;
  }

  /** Аномальная частота: увеличиваем интервал служебных обновлений, сверку гасим. */
  _backoff(reason) {
    if (!this.churnWarned) {
      this.churnWarned = true;
      console.error(`${LOG} АНОМАЛИЯ: ${this.churn.length} публикаций за ${Math.round(CHURN_WINDOW_MS / 1000)} с. Причины: ${JSON.stringify(this.diag.byReason)}. Сверка остановлена, служебные обновления разрежены. Смена сцены по-прежнему обрабатывается сразу.`);
    }
    this.diag.churnBackoff = true;
    this.refreshGap = Math.min(REFRESH_GAP_MAX_MS, this.refreshGap * 2);
    if (this.reconcileTimer) { clearInterval(this.reconcileTimer); this.reconcileTimer = null; }
    void reason;
  }
}

module.exports = new SceneWatcher();