// ФАЙЛ: js/views/home/scenes.js
/* ФАЙЛ: js/views/home/scenes.js — v1
* СЦЕНЫ OBS: авто-настройка и горячий рефреш с защитным таймером.
*
* Вынесено из homeView.js v8.1 без изменения логики и таймингов.
* ОТЛИЧИЯ ОТ МОНОЛИТА (оба — устранение скрытой связи):
*  • watchdog живёт здесь; фасад снимает его через clearWatchdog(),
*    когда сигнатура карточки изменилась и рефреш уже не идёт;
*  • пост-действие авто-настройки (обновить статус режимов) приходит
*    колбэком onDone — модуль не знает о контроллере режимов.
*/
import { store } from '../../store.js';
import { REFRESH_WATCHDOG_MS } from './constants.js';
import { packOf } from './model.js';
function api() { return window.obsAPI || null; }
function has(n) { const a = api(); return Boolean(a && typeof a[n] === 'function'); }
class ScenesController {
constructor() {
this._watchdog = null;
}
clearWatchdog() {
if (this._watchdog) { clearTimeout(this._watchdog); this._watchdog = null; }
}
async setup(onDone) {
const a = api();
if (!a || typeof a.setup !== 'function') return;
store.setState({ isProcessing: true });
store.addLog('Инициализация сцен в OBS…', 'info');
try {
const response = await a.setup(store.getState().config.obsPath);
if (response && response.status === 'error') store.addLog(`Ошибка OBS: ${response.message}`, 'error');
} catch (error) {
store.addLog(`Сбой: ${error.message}`, 'error');
} finally {
store.setState({ isProcessing: false });
if (typeof onDone === 'function') {
try { onDone(); } catch (e) { console.warn('[Home:scenes] onDone:', e); }
}
}
}
async refresh() {
const s = store.getState();
if (packOf(s).isRefreshing) return;
store.setPackInfo({ isRefreshing: true });
this.clearWatchdog();
this._watchdog = setTimeout(() => {
this._watchdog = null;
if (packOf(store.getState()).isRefreshing) {
store.setPackInfo({
isRefreshing: false,
lastRefresh: { ok: false, message: 'Таймаут: ответ о перезагрузке не получен', ts: Date.now() }
});
}
}, REFRESH_WATCHDOG_MS);
if (s.serverOnline) {
store.broadcastAction('SCENES_REFRESH', { widgets: 'all', origin: 'launcher' });
return;
}
if (has('refreshScenes')) {
try {
const result = await api().refreshScenes({ widgets: 'all', origin: 'launcher' });
store.setPackInfo({
isRefreshing: false,
lastRefresh: { ok: Boolean(result && result.ok), message: (result && result.message) || '', ts: Date.now() }
});
} catch (e) {
store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: false, message: e.message, ts: Date.now() } });
}
return;
}
store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: false, message: 'Нет связи с сервером', ts: Date.now() } });
}
}
export const scenes = new ScenesController();