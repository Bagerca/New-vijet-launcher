// ФАЙЛ: js/views/home/logs.js
/* ФАЙЛ: js/views/home/logs.js — v1
* ЖУРНАЛ СОБЫТИЙ: фильтр из URL, хвост записей с капом DOM, счётчики
* и очистка с подтверждением вторым нажатием.
*
* Вынесено из homeView.js v8.1 без изменения логики: сколько строк
* отрисовано (_rendered), когда сбрасывать терминал, когда дописывать хвост.
* DOM-операции делегированы dom.js — контроллер владеет только состоянием.
*/
import { store } from '../../store.js';
import { ARM_MS } from './constants.js';
import { logCounts, resolveLogFilter } from './model.js';
import * as dom from './dom.js';
class LogsController {
constructor() {
this._filter = 'all';
this._rendered = 0;
this._clearArmed = false;
this._clearTimer = null;
}
get filter() { return this._filter; }
get clearArmed() { return this._clearArmed; }
/** Вызывается из render(): фильтр и счётчик уже отрисованных строк. */
prepare(state, params) {
this._filter = resolveLogFilter(params, state);
this._rendered = state.logs.length;
}
/** Вызывается из onParamsChange(): фильтр только из URL, как в монолите. */
applyFilter(filter) {
this._filter = filter;
if (store.getState().logFilter !== filter) store.setState({ logFilter: filter });
dom.applyFilter(filter);
}
disarm() {
this._clearArmed = false;
if (this._clearTimer) { clearTimeout(this._clearTimer); this._clearTimer = null; }
dom.setClearArmed(false);
}
clear() {
if (!this._clearArmed) {
this._clearArmed = true;
dom.setClearArmed(true);
if (this._clearTimer) clearTimeout(this._clearTimer);
this._clearTimer = setTimeout(() => this.disarm(), ARM_MS);
return;
}
this.disarm();
store.clearLogs();
}
/** Синхронизация терминала на каждом notify Store. */
sync(state) {
const term = document.getElementById('hv-terminal');
if (!term) return;
if (state.logs.length === 0 && this._rendered > 0) {
dom.resetTerminal('Журнал очищен…');
this._rendered = 0;
} else if (state.logs.length > this._rendered) {
const fresh = state.logs.slice(this._rendered);
dom.appendLogs(fresh, this._filter);
this._rendered = state.logs.length;
}
dom.syncFilterCounts(logCounts(state.logs));
}
}
export const logs = new LogsController();