// ФАЙЛ: widgets/shared/sceneDashboard/index.js
/* ФАЙЛ: widgets/shared/sceneDashboard/index.js — v1
* ФАБРИКА ДАШБОРДОВ ЭКРАНОВ СЦЕН: жизненный цикл, маршрутизация кликов,
* подписки, склейка модулей.
*
* Вынесено из sceneDashboard.js v2. Поведение 1:1, включая D1:
*  • реестр виджетов приходит push'ем, периодического опроса нет;
*  • тик — visibleInterval (пауза в свёрнутом окне + catch-up при возврате).
*
* ОТЛИЧИЯ ОТ МОНОЛИТА (оба — устранение скрытой связи):
*  • ctx живёт в замыкании фабрики, а не в модуле: «Начало» и «Конец»
*    больше не делят одно состояние;
*  • Stage и Controls получают store/toast явно, статус-функции принимают ctx.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { setHashParams } from '../../../js/utils/hashParams.js';
import { visibleInterval } from '../../../js/utils/visibleInterval.js';
import { BRAND_PINK, BRAND_GREEN, fmtClock } from '../sceneScreens.js';
import { KINDS, RELOAD_GRACE_MS } from './constants.js';
import { preload } from './css.js';
import { renderTemplate } from './template.js';
import { Stage } from './stage.js';
import { Controls } from './controls.js';
import { pickLive, renderRoster, renderDiag, renderStatus } from './status.js';

export function createSceneDashboard(kind) {
const K = KINDS[kind] || KINDS.start;
let ctx = null;

function requestRoster() { store.broadcastAction('WIDGET_ROSTER_REQUEST', {}); }

function evaluate() {
if (!ctx) return;
try {
const state = store.getState();
const live = pickLive(ctx);
renderDiag(ctx, state, K);
renderRoster(ctx, state, K);
renderStatus(ctx, state, live, kind);
ctx.stage.evaluate();
ctx.controls.render(state, live);
} catch (e) {
console.error('[SceneDash] evaluate провален:', e);
}
}

function onClick(e) {
if (!ctx) return;
const btn = e.target.closest('[data-sc-act]');
if (!btn || btn.disabled) return;
const act = btn.getAttribute('data-sc-act');
const arg = btn.getAttribute('data-arg');
e.preventDefault();
switch (act) {
case 'refresh':
btn.classList.add('is-spin');
setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900);
ctx.stage.refresh();
ctx.toast.info('Превью перезапущено.');
return;
case 'view':
setHashParams({ view: arg === 'card' ? 'card' : null, id: K.id });
return;
case 'guides': {
const on = !btn.classList.contains('is-armed');
setHashParams({ guides: on ? '1' : null, id: K.id });
return;
}
case 'obs-refresh':
if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
ctx._rosterSig = '';
btn.classList.add('is-spin');
setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1200);
store.broadcastAction('SCENES_REFRESH', { widgets: [K.id], origin: `${K.id}-dash` });
ctx.toast.info('Перезагружаю источник экрана в OBS…');
evaluate();
return;
case 'obs-fix':
if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
ctx._rosterSig = '';
btn.classList.add('is-spin');
setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1600);
store.broadcastAction('SCENES_ENSURE', { id: K.id, origin: `${K.id}-dash` });
ctx.toast.info('Проверяю и чиню источник экрана в OBS…');
evaluate();
return;
case 'target': ctx.controls.setTarget(arg); return;
case 'palette': ctx.controls.palette(arg); return;
case 'preset': ctx.controls.preset(arg); return;
case 'brand':
if (ctx.controls.set({ accentPink: BRAND_PINK, accentGreen: BRAND_GREEN })) ctx.toast.info('Цвета возвращены к фирменным.');
return;
case 'random': ctx.controls.random(); return;
case 'reset': ctx.controls.reset(); return;
case 'copy': ctx.controls.copyChip(btn, arg || ''); return;
case 'test':
if (ctx.controls.emit(K.testAction, {})) ctx.toast.success('Появление проиграно.');
return;
case 'min-minus': ctx.controls.stepMinutes(-1); return;
case 'min-plus': ctx.controls.stepMinutes(1); return;
case 'restart':
if (ctx.controls.emit('STARTSCREEN_TIMER_RESTART', { minutes: ctx.controls.minutes() })) ctx.toast.success('Отсчёт перезапущен.');
return;
case 'quick':
if (ctx.controls.emit('STARTSCREEN_TIMER_SET', { seconds: Number(arg) || 0 })) ctx.toast.success(Number(arg) > 0 ? `Отсчёт: ${fmtClock(Number(arg))}.` : 'Показан финальный текст.');
return;
case 'pause': {
const live = pickLive(ctx);
const next = !(live && live.paused);
if (ctx.controls.emit('STARTSCREEN_TIMER_PAUSE', { paused: next })) ctx.toast.info(next ? 'Отсчёт на паузе.' : 'Отсчёт продолжен.');
return;
}
default: return;
}
}

function mount(params, state) {
const root = document.getElementById('sc-main');
if (!root) return;
unmount();
preload();
const toast = new Toast(document.getElementById('sc-toasts'), { className: 'sc-toast' });
ctx = {
kind, root, toast,
stage: new Stage({ kind, store, toast }),
controls: new Controls({ kind, store, toast }),
live: { obs: null, preview: null },
roster: [], busyUntil: 0, _rosterSig: '',
unsub: null, unsubAction: null, stopTick: null, handlers: {}
};
ctx.stage.mount(params);
ctx.controls.mount();
ctx.handlers.click = (e) => onClick(e);
ctx.handlers.input = (e) => ctx.controls.onInput(e);
ctx.handlers.change = (e) => ctx.controls.onChange(e);
root.addEventListener('click', ctx.handlers.click);
root.addEventListener('input', ctx.handlers.input);
root.addEventListener('change', ctx.handlers.change);
ctx.unsub = store.subscribe(() => evaluate());
ctx.unsubAction = store.onAction((action, payload) => {
if (!ctx) return;
if (action === 'WIDGET_ROSTER') {
ctx.roster = Array.isArray(payload && payload.widgets) ? payload.widgets : [];
evaluate();
return;
}
if (action === 'SCENES_REFRESH_RESULT' || action === 'SCENES_ENSURE_RESULT') {
const p = payload || {};
ctx.busyUntil = Date.now() + 6000;
ctx._rosterSig = '';
ctx.toast.show(p.message || 'Готово', p.ok ? 'success' : 'error');
setTimeout(() => {
if (!ctx) return;
store.broadcastAction(K.requestAction, {});
requestRoster();
}, 1400);
evaluate();
return;
}
if (action !== K.stateAction || !payload) return;
const source = payload.source === 'obs' ? 'obs' : 'preview';
ctx.live[source] = {
source,
remaining: Number(payload.remaining) || 0,
running: Boolean(payload.running),
paused: Boolean(payload.paused),
done: Boolean(payload.done),
minutes: Number(payload.minutes) || 0,
titleSize: Number(payload.titleSize) || 85,
showChatPanel: payload.showChatPanel !== false,
master: Boolean(payload.master),
ts: Number(payload.ts || Date.now())
};
if (source === 'obs') ctx.busyUntil = 0;
evaluate();
});
// D1: тик только на видимом окне; реестр приходит push'ем, не опросом.
ctx.stopTick = visibleInterval(() => evaluate(), 1000);
evaluate();
store.broadcastAction(K.requestAction, {});
requestRoster();
console.log(`[SceneDash] ${K.id} смонтирован (модульный, push-реестр + visibility-guard)`, params);
}

function onParamsChange(params) {
if (!ctx) return false;
if ((params?.id || 'player') !== K.id) return false;
ctx.stage.setParams(params);
const btn = document.getElementById('sc-guides-btn');
if (btn) {
const on = params?.guides === '1';
btn.classList.toggle('is-armed', on);
btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}
const root = document.getElementById('sc-main');
if (root) {
root.querySelectorAll('[data-sc-act="view"]').forEach(b => {
const on = b.getAttribute('data-arg') === (params?.view === 'card' ? 'card' : 'scene');
b.classList.toggle('is-active', on);
b.setAttribute('aria-pressed', on ? 'true' : 'false');
});
}
return true;
}

function unmount() {
if (!ctx) return;
console.log('[SceneDash] Размонтирование');
if (ctx.unsub) ctx.unsub();
if (ctx.unsubAction) ctx.unsubAction();
if (ctx.stopTick) ctx.stopTick();
if (ctx.root && ctx.handlers) {
ctx.root.removeEventListener('click', ctx.handlers.click);
ctx.root.removeEventListener('input', ctx.handlers.input);
ctx.root.removeEventListener('change', ctx.handlers.change);
}
ctx.controls.unmount();
ctx.stage.unmount();
ctx = null;
document.querySelectorAll('iframe#sc-preview-iframe').forEach(f => f.remove());
}

return {
render: (state, params) => renderTemplate(kind, state, params),
preload,
mount,
onParamsChange,
unmount
};
}