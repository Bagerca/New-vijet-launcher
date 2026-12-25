// ФАЙЛ: js/views/home/composite.js
/* ФАЙЛ: js/views/home/composite.js — v1
* РЕЖИМЫ СЦЕН: «Раздельно» ↔ «Слои». Статус, сборка/разборка/пересборка,
* arm-подтверждение и мост IPC-статуса.
*
* Вынесено из homeView.js v8.1 без изменения логики и текстов.
* ВАЖНО: мост onCompositeStatus ставится ОДИН РАЗ НА ПРИЛОЖЕНИЕ.
* preload не даёт unsubscribe, поэтому флаг _bridge живёт в модульном
* синглтоне и переживает unmount экрана — повторный монтаж не двоит слушатель.
*/
import { store } from '../../store.js';
import { ARM_MS } from './constants.js';
import { compositeOf } from './model.js';
function api() { return window.obsAPI || null; }
function has(n) { const a = api(); return Boolean(a && typeof a[n] === 'function'); }
class CompositeController {
constructor() {
this._bridge = false;
this._modeArmed = null;
this._modeTimer = null;
}
get modeArmed() { return this._modeArmed; }
disarm() {
this._modeArmed = null;
if (this._modeTimer) { clearTimeout(this._modeTimer); this._modeTimer = null; }
}
_arm(action) {
this._modeArmed = action;
if (this._modeTimer) clearTimeout(this._modeTimer);
this._modeTimer = setTimeout(() => { this.disarm(); store.notify(); }, ARM_MS);
store.notify();
}
installBridge() {
if (this._bridge) return;
if (!has('onCompositeStatus')) return;
try {
api().onCompositeStatus((status) => {
try { store.setCompositeInfo({ ...(status || {}), supported: true }); }
catch (e) { console.warn('[Home] Статус режимов не применён:', e); }
});
this._bridge = true;
console.log('[Home] Мост статуса режимов сцен установлен');
} catch (e) {
console.warn('[Home] onCompositeStatus не подключился:', e);
}
}
async load() {
if (!has('getCompositeStatus')) {
store.setCompositeInfo({ supported: false });
return;
}
try {
const st = await api().getCompositeStatus();
store.setCompositeInfo({ ...(st || {}), supported: true });
console.log(`[Home] Режим сцен: ${(st && st.mode) || 'split'}, слоёв ${(st && st.layerCount) || 0}`);
} catch (e) {
console.warn('[Home] Статус режимов сцен недоступен:', e.message);
store.setCompositeInfo({ supported: false, error: e.message });
}
}
async runMode(action) {
const a = api();
if (!a) return;
const method = action === 'disassemble' ? 'disassembleLayers' : 'assembleLayers';
if (typeof a[method] !== 'function') {
store.addLog('Команда режимов сцен недоступна — обновите preload.js и main.js.', 'error');
store.setCompositeInfo({ lastResult: { ok: false, message: 'preload.js без моста режимов сцен', ts: Date.now() } });
return;
}
const before = compositeOf(store.getState());
store.setCompositeInfo({ isWorking: true, workingAction: action, lastResult: null });
try {
const res = await a[method](store.getState().config.obsPath);
const ok = Boolean(res && res.status === 'ok');
const nothing = Boolean(res && res.status === 'nothing');
store.setCompositeInfo({
isWorking: false,
workingAction: null,
mode: (res && res.mode) || before.mode,
lastResult: {
ok,
message: (res && res.message) || (ok ? 'Готово.' : 'Операция не выполнена.'),
ts: Date.now()
}
});
if (!ok && !nothing && res && res.message) {
// Успех и прогресс уже пишет main.js через obs-log; здесь только немой сбой IPC.
console.warn('[Home] Режим сцен:', res.message);
}
} catch (e) {
store.setCompositeInfo({
isWorking: false,
workingAction: null,
lastResult: { ok: false, message: e.message, ts: Date.now() }
});
store.addLog(`Сбой режима сцен: ${e.message}`, 'error');
}
await this.load();
}
click(action) {
const c = compositeOf(store.getState());
if (c.isWorking || c.busy) return;
if (this._modeArmed !== action) { this._arm(action); return; }
this.disarm();
this.runMode(action);
}
/** Приём событий шины: режим мог измениться из другого окна или по IPC-пушу. */
handleBusAction(action, payload) {
if (action === 'COMPOSITE_BUSY') {
store.setCompositeInfo({ busy: Boolean(payload && payload.busy) });
return true;
}
if (action === 'COMPOSITE_MODE') {
const p = payload || {};
const cur = compositeOf(store.getState());
store.setCompositeInfo({
busy: false,
mode: p.mode || cur.mode,
lastResult: p.message ? { ok: p.status === 'ok', message: p.message, ts: p.ts || Date.now() } : cur.lastResult
});
this.load();
return true;
}
return false;
}
}
export const composite = new CompositeController();