/* ФАЙЛ: backend/serverManager.js — v10
 * ОРКЕСТРАТОР. Единственная точка рассылки изменений конфига (config.on('change')).
 *
 * Изменения v10:
 *  • конфиг пишет только configManager; broadcastToWidgets больше не трогает конфиг;
 *  • добавлен updateConfig() — публичная точка записи для IPC лаунчера;
 *  • рассылка патчей/полного конфига централизована в broadcastConfigChange;
 *  • /api/ping дополнен состоянием схемы и ревизией конфига.
 *
 * Сохранено: graceful EADDRINUSE, режимы «Раздельно ↔ Слои», пак сцен, туннель.
 */

const path = require('path');
const ConfigBridge = require('./player/configBridge');
const TitleService = require('./player/titleService');
const QueueStore = require('./player/queueStore');
const TransportState = require('./player/transportState');
const PlayerRegistry = require('./player/playerRegistry');
const PlayerCommands = require('./player/playerCommands');
const WsHub = require('./wsHub');
const SceneManager = require('./sceneManager');
const PackManager = require('./packManager');
const updateManager = require('./updateManager');
const configManager = require('./configManager');
const obsManager = require('./obsManager');
const { createHttpServer } = require('./httpServer');
const tunnelService = require('./tunnelService');

const PORT = 42069;

const config = new ConfigBridge();
const titles = new TitleService();
const queue = new QueueStore(config, titles);
const transport = new TransportState();
const registry = new PlayerRegistry();
const commands = new PlayerCommands({ config, queue, transport, registry });

const scenes = new SceneManager({
  port: PORT,
  onCompositeRefresh: (payload) => {
    if (!hub) { console.warn('[Scenes] Шина не поднята — COMPOSITE_REFRESH не доставлен'); return false; }
    hub.broadcast({ event: 'WIDGET_ACTION', action: 'COMPOSITE_REFRESH', payload: { ...payload, ts: Date.now() } });
    return true;
  }
});

const pack = new PackManager({
  rootDir: path.join(__dirname, '..'),
  getLauncherVersion: () => updateManager.getLocalVersionInfo().version
});

let httpServer = null;
let hub = null;
let remoteUpdateCallback = null;
let wired = false;
let packWired = false;
let compositeBusy = false;
let serverReady = false;

function wire() {
  if (wired) return;
  wired = true;

  queue.on('change', () => { if (hub) hub.broadcastQueue(); });
  transport.on('change', () => { if (hub) hub.broadcastTransport(); });

  registry.on('change', ({ payload, active, previous }) => {
    if (hub) hub.broadcastRoster(payload);
    if (active !== previous) commands.onActiveChanged(active, previous);
  });

  // Единая точка реакции на изменение конфига: плеер + рассылка клиентам.
  config.on('change', (cfg, meta) => {
    try { commands.onConfigChange({ autostart: false }); }
    catch (e) { console.error('[Server] onConfigChange упал:', e.message); }
    if (hub) {
      hub.broadcastConfigChange({
        config: cfg,
        rev: meta && meta.rev,
        ops: meta && meta.ops,
        exclude: meta && meta.exclude
      });
    }
  });

  commands.on('load', (payload) => { if (hub) hub.sendToActive('PLAYER_LOAD_TRACK', payload); });
  commands.on('loadTo', ({ mode, ...payload }) => { if (hub) hub.sendToMode(mode, 'PLAYER_LOAD_TRACK', payload); });
  commands.on('stop', () => { if (hub) hub.sendToActive('PLAYER_STOP', {}); });
  commands.on('stopTo', ({ mode }) => { if (hub) hub.sendToMode(mode, 'PLAYER_STOP', {}); });
  commands.on('pause', (payload) => { if (hub) hub.sendToActive('PLAYER_PAUSE', payload); });
  commands.on('mute', (payload) => { if (hub) hub.sendToActive('PLAYER_MUTE', payload); });
  commands.on('seek', (payload) => { if (hub) hub.sendToActive('PLAYER_SEEK', payload); });
  commands.on('notice', (payload) => { if (hub) hub.broadcast({ event: 'WIDGET_ACTION', action: 'PLAYER_NOTICE', payload }); });

  console.log('[Server] Модули плеера и конфиг связаны (v10)');
}

/** Публичная точка записи конфига для IPC лаунчера. Возвращает результат commit. */
function updateConfig(input, opts = {}) {
  const patch = opts.patch === true;
  const source = opts.source || 'launcher';
  const res = patch
    ? configManager.applyPatch(input, { source })
    : configManager.mergeConfig(input, { source });
  if (res.changed) {
    config.emit('change', res.config, { rev: res.rev, ops: res.ops, source, exclude: opts.exclude || [] });
  }
  return res;
}

function packRepo() {
  const conf = config.peek() || {};
  return conf.scenePackRepo || conf.githubRepo || updateManager.getLocalVersionInfo().githubRepo || null;
}

async function refreshScenes(payload = {}) {
  const result = await scenes.refresh(payload, { force: payload.force === true });
  console.log(`[Scenes] refresh (${payload.origin || 'ipc'}) → ${result.ok ? 'ok' : 'fail'}: ${result.message}`);
  if (hub) hub.broadcast({ event: 'WIDGET_ACTION', action: 'SCENES_REFRESH_RESULT', payload: { ...result, origin: payload.origin || 'ipc', ts: Date.now() } });
  return result;
}

function onPackChanged(info, kind) {
  console.log(`[Server] Пак сцен ${kind === 'rollback' ? 'откачен' : 'применён'}: v${info.version}`);
  if (hub) hub.broadcast({ event: 'WIDGET_ACTION', action: 'PACK_UPDATED', payload: { ...info, kind, ts: Date.now() } });
  refreshScenes({ widgets: 'all', origin: 'pack', force: true }).catch(e => console.error('[Server] Авто-рефреш после пака:', e.message));
}

function getCompositeStatus() {
  try { return { ...obsManager.getCompositeStatus(), busy: compositeBusy }; }
  catch (e) {
    console.error('[Composite] getStatus упал:', e.message);
    return { supported: false, mode: 'split', busy: false, exists: false, updatedAt: 0, layerCount: 0, widgetCount: 0, scenes: [], canvas: { width: 1920, height: 1080 }, error: e.message };
  }
}

function broadcastComposite(action, payload) {
  if (!hub) return;
  hub.broadcast({ event: 'WIDGET_ACTION', action, payload: { ...payload, ts: Date.now() } });
}

async function runComposite(action, customPath, sendLog) {
  const log = typeof sendLog === 'function' ? sendLog : (m, t = 'info') => console.log(`[Composite:${t}] ${m}`);
  if (compositeBusy) return { status: 'error', mode: obsManager.getCompositeMode(), message: 'Операция со слоями уже выполняется' };
  compositeBusy = true;
  broadcastComposite('COMPOSITE_BUSY', { busy: true, action });
  try {
    const result = action === 'assemble'
      ? await obsManager.assembleLayers(customPath, PORT, log)
      : await obsManager.disassembleLayers(customPath, log);
    broadcastComposite('COMPOSITE_RELOAD', { mode: result.mode, reason: action });
    broadcastComposite('COMPOSITE_MODE', { ...result });
    console.log(`[Composite] ${action} → ${result.status}: ${result.message}`);
    return result;
  } catch (e) {
    console.error(`[Composite] ${action} упал:`, e.message);
    const fail = { status: 'error', mode: obsManager.getCompositeMode(), message: e.message };
    broadcastComposite('COMPOSITE_MODE', { ...fail });
    return fail;
  } finally {
    compositeBusy = false;
    broadcastComposite('COMPOSITE_BUSY', { busy: false, action });
  }
}

function assembleComposite(customPath, sendLog) { return runComposite('assemble', customPath, sendLog); }
function disassembleComposite(customPath, sendLog) { return runComposite('disassemble', customPath, sendLog); }

function diagnostics() {
  return {
    ok: true,
    serverReady,
    clients: hub ? hub.clientCount() : 0,
    config: configManager.getStatus(),
    widgets: hub ? hub.widgetPayload() : { widgets: [] },
    pack: pack.info(),
    composite: getCompositeStatus(),
    roster: registry.payload(),
    queue: queue.payload(),
    transport: transport.payload(),
    guard: { userStopped: commands.userStopped, pendingAdvance: commands.pendingAdvance, consecutiveFailures: commands._consecutiveFailures }
  };
}

function startServers() {
  wire();

  httpServer = createHttpServer({
    config,
    resolvePackPath: (rel) => pack.resolve(rel),
    getDiagnostics: diagnostics
  });

  // Graceful: занятый порт больше НЕ роняет main-процесс.
  httpServer.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.warn(`[HTTP/WS] Порт ${PORT} уже занят другим экземпляром лаунчера. Работаю через существующий сервер; новый не поднимаю.`);
      serverReady = false;
      return;
    }
    console.error('[HTTP/WS] Ошибка сервера:', err && err.message);
  });

  httpServer.listen(PORT, () => {
    serverReady = true;
    console.log(`[HTTP/WS] Сервер запущен на порту ${PORT} (v10)`);
    queue.init();
  });

  hub = new WsHub({
    server: httpServer, config, queue, transport, registry, commands, scenes,
    onRemoteConfig: (data, meta) => { if (remoteUpdateCallback) remoteUpdateCallback(data, meta); }
  });

  if (!packWired) {
    packWired = true;
    pack.on('applied', (info) => onPackChanged(info, 'apply'));
    pack.on('rolledBack', (info) => onPackChanged(info, 'rollback'));
  }
}

/** Рассылка произвольного события. Конфигом больше не управляет. */
function broadcastToWidgets(data) {
  if (data && data.event === 'CONFIG_UPDATED') {
    console.warn('[Server] broadcastToWidgets(CONFIG_UPDATED) устарел — используй updateConfig()');
  }
  if (hub) hub.broadcast(data);
}

function setRemoteUpdateCallback(cb) {
  remoteUpdateCallback = cb;
  if (hub) hub.onRemoteConfig = cb;
}

function getLocalIP() { return tunnelService.getLocalIP(); }
async function toggleTunnel() { return tunnelService.toggleTunnel(PORT); }
function getTunnelStatus() { return tunnelService.getTunnelStatus(); }
function getPackStatus() { return { ...pack.info(), repo: packRepo() }; }
async function checkPackUpdate() { return pack.checkForUpdate(packRepo()); }
async function applyPackUpdate(opts, onStatus) { return pack.apply(opts || {}, onStatus); }
async function rollbackPack() { return pack.rollback(); }

module.exports = {
  startServers, broadcastToWidgets, setRemoteUpdateCallback, updateConfig,
  getLocalIP, toggleTunnel, getTunnelStatus,
  getPackStatus, checkPackUpdate, applyPackUpdate, rollbackPack, refreshScenes,
  getCompositeStatus, assembleComposite, disassembleComposite,
  diagnostics,
  PORT_HTTP: PORT
};