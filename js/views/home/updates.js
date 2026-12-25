// ФАЙЛ: js/views/home/updates.js
/* ФАЙЛ: js/views/home/updates.js — v1
* ЦЕНТР ОБНОВЛЕНИЙ: проверка двух каналов, установка ядра, установка пака
* сцен и откат пака с подтверждением вторым нажатием.
*
* Вынесено из homeView.js v8.1 без изменения логики, текстов и таймингов.
* ЕДИНСТВЕННОЕ ОТЛИЧИЕ: arm-состояние отката живёт здесь (а не на HomeView),
* наружу отдаётся геттером rollbackArmed для сигнатуры перерисовки.
*
* Модульный синглтон — как coreBindings и externalSources: состояние
* переживает переходы между экранами, таймер снимается на unmount.
*/
import { store } from '../../store.js';
import { ARM_MS } from './constants.js';
import { cleanVer, packOf } from './model.js';
function api() { return window.obsAPI || null; }
class UpdatesController {
constructor() {
this._rollbackArmed = false;
this._rollbackTimer = null;
}
get rollbackArmed() { return this._rollbackArmed; }
disarm() {
this._rollbackArmed = false;
if (this._rollbackTimer) { clearTimeout(this._rollbackTimer); this._rollbackTimer = null; }
}
async checkAll() {
const a = api();
if (!a) return;
store.setUpdateInfo({ isChecking: true });
store.setPackInfo({ isChecking: true });
store.addLog('Проверяю обновления ядра и пака сцен…', 'info');
const jobs = [];
if (typeof a.checkForUpdates === 'function') {
jobs.push(a.checkForUpdates().then(info => {
store.setUpdateInfo({ ...info, isChecking: false });
if (info && info.hasUpdate) store.addLog(`Доступна новая версия ядра: v${cleanVer(info.latestVersion)}!`, 'success');
}).catch(err => {
store.setUpdateInfo({ isChecking: false });
store.addLog(`Ошибка проверки ядра: ${err.message}`, 'error');
}));
} else { store.setUpdateInfo({ isChecking: false }); }
if (typeof a.checkPackUpdate === 'function') {
jobs.push(a.checkPackUpdate().then(info => {
store.setPackInfo({ ...info, isChecking: false, supported: true });
if (info && info.hasUpdate) store.addLog(`Доступен пак сцен v${cleanVer(info.latestVersion)}!`, 'success');
else if (info && info.error) store.addLog(`Проверка пака: ${info.error}`, 'warn');
}).catch(err => {
store.setPackInfo({ isChecking: false, supported: false });
store.addLog(`Ошибка проверки пака: ${err.message}`, 'error');
}));
} else { store.setPackInfo({ isChecking: false, supported: false }); }
await Promise.allSettled(jobs);
}
async applyCore() {
const a = api();
const u = store.getState().updateInfo;
if (!a || typeof a.startUpdate !== 'function' || !u.downloadUrl) return;
store.setUpdateInfo({ isUpdating: true, progressPercent: 5, statusText: 'Старт загрузки…' });
store.addLog(`Запуск обновления ядра до v${cleanVer(u.latestVersion)}…`, 'info');
try {
const result = await a.startUpdate(u.downloadUrl);
if (result && result.success) {
store.addLog('Ядро лаунчера успешно обновлено!', 'success');
store.setUpdateInfo({ hasUpdate: false, isUpdating: false, currentVersion: cleanVer(u.latestVersion) });
if (typeof a.setup === 'function') await a.setup(store.getState().config.obsPath);
} else {
store.addLog(`Ошибка обновления: ${(result && result.error) || 'неизвестно'}`, 'error');
store.setUpdateInfo({ isUpdating: false, statusText: 'Сбой' });
}
} catch (err) {
store.addLog(`Критическая ошибка обновления: ${err.message}`, 'error');
store.setUpdateInfo({ isUpdating: false });
}
}
async applyPack() {
const a = api();
const p = packOf(store.getState());
if (!a || typeof a.applyPackUpdate !== 'function' || !p.downloadUrl) return;
store.setPackInfo({ isApplying: true, progressPercent: 5, statusText: 'Старт загрузки пака…' });
store.addLog(`Установка пака сцен v${cleanVer(p.latestVersion)}…`, 'info');
try {
const result = await a.applyPackUpdate({ downloadUrl: p.downloadUrl, tag: p.tag, version: p.latestVersion });
if (result && result.success) {
store.addLog(`Пак сцен v${result.version} активирован. Авто-перезагрузка сцен…`, 'success');
store.setPackInfo({ hasUpdate: false, isApplying: false, installedVersion: result.version });
} else {
store.addLog(`Ошибка пака сцен: ${(result && result.error) || 'неизвестно'}`, 'error');
store.setPackInfo({ isApplying: false, statusText: 'Сбой' });
}
} catch (err) {
store.addLog(`Критическая ошибка пака: ${err.message}`, 'error');
store.setPackInfo({ isApplying: false });
}
}
async rollback() {
const a = api();
if (!a || typeof a.rollbackPack !== 'function') return;
if (!this._rollbackArmed) {
this._rollbackArmed = true;
store.addLog('Откат пака сцен — подтвердите повторным нажатием.', 'warn');
if (this._rollbackTimer) clearTimeout(this._rollbackTimer);
this._rollbackTimer = setTimeout(() => { this.disarm(); store.notify(); }, ARM_MS);
store.notify();
return;
}
this.disarm();
store.addLog('Откат пака сцен к предыдущей версии…', 'info');
try {
const result = await a.rollbackPack();
if (!result || !result.success) store.addLog(`Откат: ${(result && result.error) || 'не выполнен'}`, 'warn');
} catch (e) { store.addLog(`Ошибка отката: ${e.message}`, 'error'); }
}
}
export const updates = new UpdatesController();