// ФАЙЛ: backend/wsHub.js
/* ФАЙЛ: backend/wsHub.js — v8.1
* ШИНА. Конфиг НЕ пишется напрямую: единственный писатель — configManager,
* рассылка изменений централизована в serverManager по событию 'change'.
*
* НОВОЕ В v8.1 (фикс потери удалений — «залипание» темы и гирлянды):
*  • _flushConfigWrites коалесцирует ПУТИ (ops), а не объекты. Старая схема
*    schema.merge({}, opsToObject(ops)) теряла null: удаление ключа в пустом
*    аккумуляторе — no-op, сервер никогда не узнавал про delete. Из-за этого
*    theme:null (откат новогодней темы) не доезжал до конфига: сервер хранил
*    theme дальше, возвращал его полным снимком через remote-config-update,
*    кнопка «залипала» на третьем клике, а гирлянда не гасла.
*    Теперь пакет уходит как config.update(ops, { patch:true }) → applyPatch:
*    null доезжает и удаляет ключ (паритет с schema.applyOps / configOps).
*    Конфликтующие пути (предок/потомок) внутри пакета вычищаются —
*    побеждает последняя запись, семантика предсказуема.
*
* СОХРАНЕНО ИЗ v8:
*  • СИСТЕМНЫЕ КОМАНДЫ МОДЕРАТОРОВ ИЗ ЧАТА. CHAT_COMMAND с !refresh / !packcheck /
*    !packupdate / !packrollback перехватывается шиной и исполняется НА СЕРВЕРЕ.
*    Гейт: только модераторы и стример (tags.mod / badges.broadcaster).
*
* СОХРАНЕНО ИЗ v7.1:
*  • broadcastConfigChange: пустые ops → полный снимок proto-2 клиентам;
*  • UPDATE_CONFIG: старый {data} и новый {patch}, coalescing 100 мс;
*  • CONFIG_REQUEST, реестры, ретрансляция WIDGET_ACTION текстовым кадром.
*/
const WebSocket = require('ws');
const schema = require('./config/schema');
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
class WsHub {
constructor({ server, config, queue, transport, registry, commands, scenes, pack, onRemoteConfig }) {
this.config = config;
this.queue = queue;
this.transport = transport;
this.registry = registry;
this.commands = commands;
this.scenes = scenes || null;
this.pack = pack || null;
this.onRemoteConfig = onRemoteConfig;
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
this._bind();
this._sweepTimer = setInterval(() => { this.registry.sweep(); this._sweepWidgets(); }, 3000);
this._pingTimer = setInterval(() => this._keepalive(), 15000);
console.log('[WS] Шина v8.1 поднята: патч-протокол + единый писатель конфига + коалесцирование ops с сохранением null');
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
/**
* Коалесцирование правок за 100 мс.
* ВАЖНО: сливаем ПЛОСКИЕ ПУТИ, а не объекты. null — это удаление ключа,
* и он обязан доехать до configManager.applyPatch. Слияние объектов в пустой
* аккумулятор (старая реализация) молча съедало любые удаления.
* legacy-пакеты {data} конвертируются в ops через schema.diff({}, data):
* diff сохраняет null как значение, атомарные пути отдаёт целиком.
*/
_flushConfigWrites() {
this._configTimer = null;
const batch = this._pendingWrites;
this._pendingWrites = [];
if (batch.length === 0) return;
const ops = {};
const exclude = [];
let baseRev = null;
const assignOps = (map) => {
if (!schema.isPlainObject(map)) return;
for (const [pathStr, value] of Object.entries(map)) {
// Последняя запись побеждает: убираем конфликтующие предков/потомков,
// чтобы пакет не содержал одновременно 'theme' и 'theme.id'.
for (const existing of Object.keys(ops)) {
if (existing === pathStr || existing.startsWith(pathStr + '.') || pathStr.startsWith(existing + '.')) {
delete ops[existing];
}
}
ops[pathStr] = value;
}
};
for (const item of batch) {
if (item.data) assignOps(schema.diff({}, item.data));
if (item.ops) assignOps(item.ops);
if (item.ws && !exclude.includes(item.ws)) exclude.push(item.ws);
if (item.baseRev !== null) baseRev = baseRev === null ? item.baseRev : Math.min(baseRev, item.baseRev);
}
try {
// baseRev носит информационный характер: решение о no-op принимает
// configManager через diff, а не адаптер по совпадению ревизий.
// patch:true → applyPatch(ops): null удаляет ключ (единая семантика алгебры).
this.config.update(ops, { patch: true, source: 'ws', exclude, baseRev });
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