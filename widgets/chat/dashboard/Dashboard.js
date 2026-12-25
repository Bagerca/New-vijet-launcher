// ФАЙЛ: widgets/chat/dashboard/Dashboard.js
/* ФАЙЛ: widgets/chat/dashboard/Dashboard.js — v10
*
* НОВОЕ В v10:
*   BubbleInspector монтируется ПОВЕРХ верхнего стенда и открывается кнопкой
*   «Посмотреть» панели кастомных баблов. Панель больше не рисует превью.
*   Маршруты: cb-inspect / cb-toggle / cb-del / cb-assign; select вида
*   обрабатывает CustomPanel.onChange; Esc и +/− забирает осмотр.
*
* СОХРАНЕНО ИЗ v9: kit-шапка + стенд, оформление, поведение/фильтры,
* лаборатория, живая телеметрия CHAT_STATE, visibleInterval-тик, полный unmount.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { visibleInterval } from '../../../js/utils/visibleInterval.js';
import { normalizeChatConfig, CHAT_DEFAULTS } from '../config.js';
import { DashboardHeader, CommandsDialog, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { StageView } from './stage.js';
import { ControlsController } from './controls.js';
import { ComposerPanel } from './composer.js';
import { CustomPanel } from './customPanel.js';
import { BubbleInspector } from './bubbleInspector.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, HEADER_CFG, COMMANDS } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

let ctx = null;
let cssPromise = null;

function loadOneCss({ id, href }) {
return new Promise((resolve) => {
const existing = document.getElementById(id);
if (existing) {
if (existing.getAttribute('href') !== href) {
existing.dataset.loaded = '0';
existing.addEventListener('load', () => { existing.dataset.loaded = '1'; resolve(true); }, { once: true });
existing.addEventListener('error', () => resolve(false), { once: true });
existing.setAttribute('href', href);
return;
}
if (existing.dataset.loaded === '1') { resolve(true); return; }
existing.addEventListener('load', () => resolve(true), { once: true });
existing.addEventListener('error', () => resolve(false), { once: true });
return;
}
const link = document.createElement('link');
link.id = id;
link.rel = 'stylesheet';
link.href = href;
link.dataset.loaded = '0';
link.onload = () => { link.dataset.loaded = '1'; resolve(true); };
link.onerror = () => {
console.error('[ChatDash:css] не загрузился:', href);
link.remove();
resolve(false);
};
document.head.appendChild(link);
});
}

function pruneStaleCss() {
try {
const keep = new Set(CSS_FILES.map(f => f.id));
document.querySelectorAll('link[id^="cd-css-"]').forEach(link => {
if (keep.has(link.id)) return;
link.remove();
console.log('[ChatDash:css] снят устаревший стиль:', link.id);
});
} catch (e) {
console.warn('[ChatDash:css] очистка устаревших стилей не удалась:', e);
}
}

function preload() {
if (cssPromise) return cssPromise;
pruneStaleCss();
const t0 = performance.now();
const all = Promise.all([preloadKit(), ...CSS_FILES.map(loadOneCss)]).then((results) => {
const ok = results.every(Boolean);
if (ok) console.log(`[ChatDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
else console.warn('[ChatDash:css] часть стилей недоступна — возможен деградированный вид');
return ok;
});
let timer = null;
const guard = new Promise((resolve) => {
timer = setTimeout(() => { console.warn(`[ChatDash:css] таймаут ${CSS_TIMEOUT}мс`); resolve(false); }, CSS_TIMEOUT);
});
cssPromise = Promise.race([all, guard]).then((ok) => {
if (timer) { clearTimeout(timer); timer = null; }
if (!ok) cssPromise = null;
return ok;
});
return cssPromise;
}

function pickLive() {
if (!ctx) return null;
const now = Date.now();
const { obs, preview } = ctx.live;
if (obs && now - obs.ts < LIVE_TTL) return obs;
if (preview && now - preview.ts < LIVE_TTL) return preview;
return null;
}

function evaluate() {
if (!ctx) return;
try {
const state = store.getState();
const c = normalizeChatConfig(state.config.widgets.chat);
const live = pickLive();
ctx.header.sync(state);
ctx.stage.evaluate(state, live);
ctx.controls.sync(c);
ctx.custom.render(state);
ctx.composer.render(state);
ctx.inspector.sync(state);
} catch (e) {
console.error('[ChatDash] evaluate провален:', e);
}
}

function onClick(e) {
if (!ctx) return;
const setBtn = e.target.closest('[data-cd-set]');
if (setBtn) {
e.preventDefault();
ctx.controls.setSegment(setBtn.getAttribute('data-cd-set'), setBtn.getAttribute('data-cd-value'));
return;
}
const btn = e.target.closest('[data-cd-act]');
if (!btn || btn.disabled) return;
const act = btn.getAttribute('data-cd-act');
const arg = btn.getAttribute('data-arg');
e.preventDefault();
switch (act) {
case 'random': ctx.controls.randomize(); return;
case 'export': ctx.controls.exportJson(); return;
case 'preset': ctx.composer.applyPreset(arg); return;
case 'emote': ctx.composer.addEmote(arg); return;
case 'randcolor': ctx.composer.randColor(); return;
case 'send': ctx.composer.send(); return;
case 'burst': ctx.composer.burst(); return;
case 'pause': ctx.composer.togglePause(); return;
case 'clear': ctx.composer.clearChat(); return;
case 'cb-inspect': ctx.inspector.open(ctx.custom.selectedKind()); return;
case 'cb-assign': ctx.custom.assign(); return;
case 'cb-toggle': ctx.custom.toggle(arg); return;
case 'cb-del': ctx.custom.remove(arg); return;
default: return;
}
}

function onInput(e) { if (ctx) ctx.controls.onInput(e); }

function onChange(e) {
if (!ctx) return;
if (ctx.composer.onChange(e)) return;
if (ctx.custom.onChange(e)) return;
ctx.controls.onChange(e);
}

function onKey(e) {
if (!ctx) return;
if (ctx.inspector.onKey(e)) return;
if (ctx.composer.onKey(e)) return;
ctx.custom.onKey(e);
}

function resetWidget() {
if (!ctx) return;
try {
store.updateConfig({ widgets: { chat: { ...CHAT_DEFAULTS } } });
ctx.toast.success('Настройки чата сброшены. Системные баблы остались у своих ников.');
console.log('[ChatDash] сброс выполнен (полные CHAT_DEFAULTS)');
} catch (e) {
console.error('[ChatDash] Сброс не удался:', e);
ctx.toast.error('Сброс не удался.');
}
}

function mount(params, state) {
const root = document.getElementById('cd-main');
if (!root) return;
unmount();
preload();

const toast = new Toast(document.getElementById('cd-toasts'), { className: 'cd-toast' });
const commands = new CommandsDialog({ toast, widgetId: 'chat', title: HEADER_CFG.title, commands: COMMANDS });
const stage = new StageView({
store, toast,
onShow: () => {
store.updateConfig({ widgets: { chat: { isActive: true } } });
toast.success('Чат снова на экране.');
}
});
const header = new DashboardHeader({
store, toast, cfg: HEADER_CFG,
onRefresh: () => stage.refresh(),
onCommands: () => commands.openViaHash(),
onReset: () => resetWidget()
});
const inspector = new BubbleInspector({ store, toast });

ctx = {
root, toast, header, commands, stage, inspector,
controls: new ControlsController({ root, store, toast }),
custom: new CustomPanel({ root, store, toast, onInspect: (id) => inspector.open(id) }),
composer: new ComposerPanel({ root, store, toast }),
live: { obs: null, preview: null },
unsub: null, unsubAction: null, stopTick: null, handlers: {}
};

header.mount(root);
commands.mount(root);
stage.mount(root);
inspector.mount(root);
ctx.controls.mount();
ctx.custom.mount();
ctx.composer.mount();

ctx.handlers.click = (e) => onClick(e);
ctx.handlers.input = (e) => onInput(e);
ctx.handlers.change = (e) => onChange(e);
ctx.handlers.key = (e) => onKey(e);
root.addEventListener('click', ctx.handlers.click);
root.addEventListener('input', ctx.handlers.input);
root.addEventListener('change', ctx.handlers.change);
root.addEventListener('keydown', ctx.handlers.key);

ctx.unsub = store.subscribe(() => evaluate());
ctx.unsubAction = store.onAction((action, payload) => {
if (!ctx || action !== 'CHAT_STATE' || !payload) return;
const source = payload.source === 'obs' ? 'obs' : 'preview';
ctx.live[source] = {
source,
count: Number(payload.count ?? 0),
ts: Number(payload.ts || Date.now())
};
evaluate();
});

ctx.stopTick = visibleInterval(() => evaluate(), 1000);

commands.setParam(params);
evaluate();
store.broadcastAction('CHAT_REQUEST_STATE', {});
console.log('[ChatDash] v10 смонтирован (список видов + осмотр поверх стенда)', params);
}

function onParamsChange(params) {
if (!ctx) return false;
if ((params?.id || 'player') !== 'chat') return false;
ctx.commands.setParam(params);
evaluate();
return true;
}

function unmount() {
if (!ctx) return;
console.log('[ChatDash] Размонтирование');
if (ctx.unsub) ctx.unsub();
if (ctx.unsubAction) ctx.unsubAction();
if (ctx.stopTick) ctx.stopTick();
if (ctx.root && ctx.handlers) {
ctx.root.removeEventListener('click', ctx.handlers.click);
ctx.root.removeEventListener('input', ctx.handlers.input);
ctx.root.removeEventListener('change', ctx.handlers.change);
ctx.root.removeEventListener('keydown', ctx.handlers.key);
}
ctx.inspector.unmount();
ctx.header.unmount();
ctx.commands.unmount();
ctx.stage.unmount();
ctx.controls.unmount();
ctx.custom.unmount();
ctx.composer.unmount();
ctx = null;
document.querySelectorAll('iframe#dk-preview-iframe, iframe#cd-preview-iframe').forEach(f => f.remove());
}