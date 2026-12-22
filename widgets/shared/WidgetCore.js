// ФАЙЛ: widgets/shared/WidgetCore.js
/* ФАЙЛ: widgets/shared/WidgetCore.js — v10 (ФАСАД + decor-расширения + сон сцены)
* РАНТАЙМ ВИДЖЕТА: тонкий фасад над доменами core/*.
*
* НОВОЕ В v10 (пункт C): подключён домен сна (core/sleep.js).
* По команде сервера SCENE_ACTIVE виджет, которого нет на активной сцене,
* ставит html.sp-asleep — его CSS-анимации замирают, композитор не тратит
* кадры. Страница НЕ выгружается, heartbeat и шина продолжают работать.
* Виджет может отреагировать сам: callbacks.onSceneSleepChange(asleep, info).
*
* СОХРАНЕНО ИЗ v9: generic decor-рантайм. Ядро не знает ни об одной теме.
* Публичный API расширен аддитивно: asleep / sceneState.
* callbacks — единый мутируемый объект, прикладной onConfigUpdate сохраняется
* в ctx._baseConfigCb и оборачивается ровно один раз.
*/
import { PROTO, INSTANCE_ID, IS_PREVIEW, detectWidgetId } from './core/env.js';
import { createConfig } from './core/config.js';
import { createBus } from './core/bus.js';
import { createTmi } from './core/tmi.js';
import { createEmotes } from './core/emotes.js';
import { createDecor } from './core/decor.js';
import { createSleep } from './core/sleep.js';
import './extensions.js';

/* Общий внутренний контекст. Identity мутируется через init. */
const ctx = {
  widgetId: detectWidgetId(),
  source: IS_PREVIEW ? 'preview' : 'obs',
  instanceId: INSTANCE_ID,
  proto: PROTO,
  watch: null,
  inited: false,
  _baseConfigCb: null,
  callbacks: {
    onConfigUpdate: (config) => {},
    onTwitchCommand: (cmd, args, tags, message, meta) => {},
    onTwitchMessage: (tags, message) => {},
    onTwitchEvent: (kind, payload) => {},
    onWidgetAction: (action, payload) => {},
    onMasterStatusChange: (isMaster) => {},
    onSceneSleepChange: (asleep, info) => {},
    onSocketOpen: () => {}
  },
  hooks: {}
};

const config = createConfig(ctx);
const bus = createBus(ctx);
const tmi = createTmi(ctx);
const emotes = createEmotes(ctx);
const decor = createDecor(ctx);
const sleep = createSleep(ctx);

/* Wiring: домены общаются только через эти хуки (без циклических импортов). */
ctx.hooks.sendRaw = (obj) => bus.sendRaw(obj);
ctx.hooks.isOnline = () => bus.isOpen();
ctx.hooks.connectWS = () => bus.connect();
ctx.hooks.requestConfig = () => bus.requestConfig();
ctx.hooks.isAuthoritative = () => config.authoritative;
ctx.hooks.isMaster = () => tmi.isMaster;
ctx.hooks.getRev = () => config.rev;
ctx.hooks.currentChannel = () => tmi.currentChannel;
ctx.hooks.onChannelChanged = (channel) => { emotes.load(channel); tmi.setup(channel); };
ctx.hooks.applyFull = (data) => config.applyFull(data);
ctx.hooks.applyPatch = (ops, rev) => config.applyPatch(ops, rev);
ctx.hooks.applyAck = (ops, rev) => config.applyAck(ops, rev);
ctx.hooks.applyStorage = (raw) => config.applyStorage(raw);
ctx.hooks.dispatchChatCommand = (payload) => tmi.dispatch(payload);
ctx.hooks.applySceneState = (payload) => sleep.apply(payload);

/** Единая обёртка прикладного колбэка: виджет → декорации. Идемпотентна. */
function composeConfigCallback() {
  ctx.callbacks.onConfigUpdate = (nextConfig) => {
    try {
      if (typeof ctx._baseConfigCb === 'function') ctx._baseConfigCb(nextConfig);
    } catch (e) {
      console.error(`[WidgetCore:${ctx.widgetId}] onConfigUpdate виджета упал:`, e);
    }
    decor.sync(nextConfig);
  };
}

export const WidgetCore = {
  /* ---------------- живые поля (геттеры проксируют состояние доменов) ---------------- */
  get globalConfig() { return config.globalConfig; },
  get rev() { return config.rev; },
  get ws() { return bus.ws; },
  get roster() { return bus.roster; },
  get rosterTs() { return bus.rosterTs; },
  get isMaster() { return tmi.isMaster; },
  get tmiClient() { return tmi.client; },
  get currentChannel() { return tmi.currentChannel; },
  get bus() { return tmi.bus; },
  get thirdPartyEmotes() { return emotes.map; },
  get widgetId() { return ctx.widgetId; },
  get source() { return ctx.source; },
  get instanceId() { return ctx.instanceId; },
  get proto() { return ctx.proto; },
  get watch() { return ctx.watch; },
  get callbacks() { return ctx.callbacks; },
  get _inited() { return ctx.inited; },
  /** true — виджет вне активной сцены, его CSS-анимации на паузе. */
  get asleep() { return sleep.asleep; },
  get sceneState() { return { scene: sleep.scene, known: sleep.known, asleep: sleep.asleep }; },

  /* ------------------------------------------------------ жизненный цикл */
  init(callbacks = {}) {
    const { widgetId, source, watch, ...rest } = callbacks || {};
    if (widgetId) ctx.widgetId = String(widgetId).toLowerCase();
    if (source) ctx.source = String(source);
    if (Array.isArray(watch) && watch.length) ctx.watch = watch.map(x => String(x).toLowerCase());
    if (typeof rest.onConfigUpdate === 'function') ctx._baseConfigCb = rest.onConfigUpdate;
    ctx.callbacks = { ...ctx.callbacks, ...rest };
    composeConfigCallback();

    if (ctx.inited) {
      console.log(`[WidgetCore:${ctx.widgetId}] Повторный init — только переприменяю конфиг`);
      config.reapply();
      decor.sync(config.globalConfig);
      return;
    }
    ctx.inited = true;
    bus.setupStorageListeners();
    window.addEventListener('pagehide', () => this.shutdown());
    config.load();
    decor.sync(config.globalConfig);
    console.log(`[WidgetCore:${ctx.widgetId}] v10 запущен (${ctx.source}), протокол ${ctx.proto}`);
  },

  shutdown() {
    sleep.shutdown();
    decor.shutdown();
    config.shutdown();
    bus.shutdown();
    tmi.shutdown();
  },

  /* --------------------------------------------------------------- конфиг */
  updateWidgetConfig(widgetId, newWidgetData) {
    return config.updateWidgetConfig(widgetId, newWidgetData);
  },

  /* ----------------------------------------------------------------- шина */
  sendAction(action, payload) { return bus.sendAction(action, payload); },
  broadcastState(payload) { tmi.broadcastState(payload); },
  hasObsInstance(widgetId) { return bus.hasObsInstance(widgetId); },
  canWriteConfig(widgetId) { return bus.canWriteConfig(widgetId); },

  /* --------------------------------------------------------------- смайлы */
  parseMessageToHTML(text, twitchEmotes) { return emotes.parseMessageToHTML(text, twitchEmotes); },
  getEmotesFromMessage(text, twitchEmotes) { return emotes.getEmotesFromMessage(text, twitchEmotes); }
};