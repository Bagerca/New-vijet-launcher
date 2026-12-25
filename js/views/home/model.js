// ФАЙЛ: js/views/home/model.js
/* ФАЙЛ: js/views/home/model.js — v1
* ЧИСТАЯ МОДЕЛЬ ЭКРАНА: форматтеры, здоровье системы, счётчики журнала
* и сигнатуры частичной перерисовки.
*
* Без DOM и без экземпляра Store. Из store.js берутся ТОЛЬКО объекты-дефолты
* (PACK_DEFAULTS / COMPOSITE_DEFAULTS) — это данные, а не состояние.
*
* ЕДИНСТВЕННОЕ ОТЛИЧИЕ ОТ МОНОЛИТА: сигнатуры обновлений и режимов получают
* arm-состояние параметром `ui`, а не читают объект HomeView. Скрытая связь
* «разметка → вью» разорвана; состав сигнатур не изменён.
*/
import { PACK_DEFAULTS, COMPOSITE_DEFAULTS } from '../../store.js';
import { icons } from '../../utils/icons.js';
import { LOG_FILTERS } from './constants.js';
export function esc(s) {
return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export function ic(n) { return typeof icons[n] === 'function' ? icons[n]() : ''; }
export function cleanVer(v) { return v ? String(v).replace(/^(?:pack-)?v+/i, '') : ''; }
export function packOf(state) { return { ...PACK_DEFAULTS, ...((state && state.packInfo) || {}) }; }
export function compositeOf(state) { return { ...COMPOSITE_DEFAULTS, ...((state && state.compositeInfo) || {}) }; }
export function pct(v) { return Math.max(0, Math.min(100, Number(v) || 0)); }
export function fmtTime(ts) {
try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
catch (e) { return ''; }
}
export function plural(n, one, few, many) {
const v = Math.abs(Number(n) || 0) % 100;
const d = v % 10;
if (v > 10 && v < 20) return many;
if (d > 1 && d < 5) return few;
if (d === 1) return one;
return many;
}
/** Сводка здоровья системы. В норме молчим — тайлы ниже уже всё показывают. */
export function healthOf(state) {
if (!state.serverOnline) return { tone: 'bad', text: 'Сервер оффлайн — команды не доставляются' };
if (state.obsStatus !== 'connected') return { tone: 'warn', text: 'OBS не подключён — сцены не управляются' };
return { tone: 'ok', text: 'Система готова' };
}
export function alertModel(state) {
const h = healthOf(state);
return { tone: h.tone, text: h.text, hidden: h.tone === 'ok' };
}
export function alertClass(m) {
return `hv-alert is-${m.tone}${m.hidden ? ' is-hidden' : ''}`;
}
export function logCounts(logs) {
const c = { all: logs.length, info: 0, success: 0, warn: 0, error: 0 };
logs.forEach(l => { if (c[l.type] !== undefined) c[l.type]++; });
return c;
}
/** Фильтр журнала из URL (render учитывает и состояние, onParamsChange — только URL). */
export function resolveLogFilter(params, state) {
const raw = (params && params.logFilter) || (state && state.logFilter) || 'all';
return LOG_FILTERS.some(f => f.id === raw) ? raw : 'all';
}
/* ------------------------------------------------- сигнатуры перерисовки */
export function statusSig(s) {
const p = packOf(s);
return [s.obsStatus, s.serverOnline, s.config.twitchChannel, p.installedVersion, cleanVer((s.updateInfo || {}).currentVersion)].join('|');
}
export function updatesSig(s, ui) {
const u = s.updateInfo || {}; const p = packOf(s);
return JSON.stringify([
u.hasUpdate, u.isChecking, u.isUpdating, u.progressPercent, u.statusText, u.currentVersion, u.latestVersion, u.releaseNotes,
p.hasUpdate, p.isChecking, p.isApplying, p.progressPercent, p.statusText, p.installedVersion, p.latestVersion, p.releaseNotes, p.canRollback, p.previousVersion, p.supported,
s.isElectronEnv, Boolean(ui && ui.rollbackArmed)
]);
}
export function scenesSig(s) {
const p = packOf(s);
return [s.isProcessing, s.isElectronEnv, s.serverOnline, p.isRefreshing, JSON.stringify(p.lastRefresh)].join('|');
}
export function compositeSig(s, ui) {
const c = compositeOf(s);
return JSON.stringify([
s.isElectronEnv, c.supported, c.mode, c.busy, c.isWorking, c.workingAction,
c.layerCount, c.widgetCount, c.updatedAt, c.exists,
(c.scenes || []).map(x => [x.short, x.layers, x.widgets]),
c.lastResult && c.lastResult.ts, c.lastResult && c.lastResult.message,
(ui && ui.modeArmed) || null
]);
}