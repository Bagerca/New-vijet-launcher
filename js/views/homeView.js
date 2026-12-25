// ФАЙЛ: js/views/homeView.js
/* ФАЙЛ: js/views/homeView.js — v9 (ФАСАД: разметка + модель + DOM + 4 контроллера)
* «ЦЕНТР УПРАВЛЕНИЯ». Тонкий оркестратор: контекст экрана, роутинг кликов,
* подписки Store и частичная перерисовка по сигнатурам.
*
* СОСТАВ (js/views/home/):
*   constants.js — фильтры журнала, ARM_MS, кап DOM, watchdog;
*   model.js     — форматтеры, здоровье, счётчики, сигнатуры (без DOM);
*   template.js  — вся разметка пяти карточек (чистая);
*   dom.js       — точечные апдейтеры (единственный писатель в документ);
*   updates.js   — центр обновлений + arm отката;
*   scenes.js    — авто-настройка и горячий рефреш + watchdog;
*   composite.js — режимы сцен + мост IPC (один раз на приложение);
*   logs.js      — журнал: фильтр, хвост, очистка.
*
* ПОВЕДЕНИЕ 1:1 с монолитом v8.1. Публичный API экрана не изменён —
* js/app.js и роутер продолжают импортировать HomeView отсюда.
*
* ЕДИНСТВЕННОЕ ОТЛИЧИЕ: arm-состояние собирается из контроллеров и передаётся
* в разметку/сигнатуры параметром `ui`. Скрытая связь «template → HomeView»
* из монолита устранена.
*/
import { store } from '../store.js';
import * as model from './home/model.js';
import { renderHome, statusTilesHtml, updatesInnerHtml, scenesInnerHtml, compositeInnerHtml } from './home/template.js';
import * as dom from './home/dom.js';
import { updates } from './home/updates.js';
import { scenes } from './home/scenes.js';
import { composite } from './home/composite.js';
import { logs } from './home/logs.js';
let ctx = null;
function uiState() {
return {
rollbackArmed: updates.rollbackArmed,
clearArmed: logs.clearArmed,
modeArmed: composite.modeArmed
};
}
/** Частичная перерисовка: карточка обновляется только при смене её сигнатуры. */
function evaluate(s) {
try {
const ui = uiState();
const sigS = model.statusSig(s);
if (sigS !== HomeView._sigStatus) {
HomeView._sigStatus = sigS;
dom.setTilesHtml(statusTilesHtml(s));
dom.syncAlert(s);
}
const sigU = model.updatesSig(s, ui);
if (sigU !== HomeView._sigUpdates) {
HomeView._sigUpdates = sigU;
dom.setCardHtml('hv-updates', updatesInnerHtml(s, ui));
}
const sigC = model.scenesSig(s);
if (sigC !== HomeView._sigScenes) {
HomeView._sigScenes = sigC;
if (!model.packOf(s).isRefreshing) scenes.clearWatchdog();
dom.setCardHtml('hv-scenes', scenesInnerHtml(s));
}
const sigM = model.compositeSig(s, ui);
if (sigM !== HomeView._sigComposite) {
HomeView._sigComposite = sigM;
dom.setCardHtml('hv-composite', compositeInnerHtml(s, ui));
}
logs.sync(s);
} catch (err) {
console.warn('[Home] Ошибка синхронизации:', err);
}
}
function onClick(e) {
if (!ctx) return;
const btn = e.target.closest('[data-hv-act]');
if (!btn || btn.disabled) return;
e.preventDefault();
const act = btn.getAttribute('data-hv-act');
if (act === 'check-all') updates.checkAll();
else if (act === 'apply-core') updates.applyCore();
else if (act === 'apply-pack') updates.applyPack();
else if (act === 'rollback') updates.rollback();
else if (act === 'setup') scenes.setup(() => composite.load());
else if (act === 'refresh') scenes.refresh();
else if (act === 'clear-logs') logs.clear();
else if (act === 'mode-refresh') composite.load();
else if (act === 'mode-assemble') composite.click('assemble');
else if (act === 'mode-disassemble') composite.click('disassemble');
else if (act === 'mode-rebake') composite.click('rebake');
}
export const HomeView = {
_sigStatus: '',
_sigUpdates: '',
_sigScenes: '',
_sigComposite: '',
render: (state, params) => {
const ui = uiState();
logs.prepare(state, params);
HomeView._sigStatus = model.statusSig(state);
HomeView._sigUpdates = model.updatesSig(state, ui);
HomeView._sigScenes = model.scenesSig(state);
HomeView._sigComposite = model.compositeSig(state, ui);
return renderHome(state, params, ui);
},
onParamsChange: (params) => {
logs.applyFilter(model.resolveLogFilter(params));
return true;
},
mount: () => {
const root = document.getElementById('hv-root');
if (!root) return;
dom.scrollTerminal();
ctx = { root, click: null, unsub: null, unsubActions: null };
ctx.click = (e) => onClick(e);
root.addEventListener('click', ctx.click);
composite.installBridge();
composite.load();
// Шина сервера: режим мог измениться из другого окна или по IPC-пушу.
ctx.unsubActions = store.onAction((action, payload) => {
try { composite.handleBusAction(action, payload); }
catch (e) { console.warn('[Home] Событие режимов сцен не обработано:', e); }
});
ctx.unsub = store.subscribe((s) => evaluate(s));
console.log('[Home] v9 смонтирован (фасад + модули: пульт, обновления, сцены, режимы, журнал)');
},
unmount: () => {
if (!ctx) return;
if (ctx.unsub) ctx.unsub();
if (ctx.unsubActions) ctx.unsubActions();
if (ctx.root && ctx.click) ctx.root.removeEventListener('click', ctx.click);
ctx = null;
scenes.clearWatchdog();
updates.disarm();
logs.disarm();
composite.disarm();
// Мост composite НЕ снимается: preload без unsubscribe, он один на приложение.
}
};