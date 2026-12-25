// ФАЙЛ: widgets/ticker/dashboard/Dashboard.js
/* ФАЙЛ: widgets/ticker/dashboard/Dashboard.js — v3
*
* Оркестратор бегущей строки на общем dashboardKit.
* Состав: шапка кита → превью → «Ротация/Оформление/Лаборатория» + лента.
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2: загрузчик стилей сверяет href существующего
* <link> — при смене CSS_VERSION стиль перезагружается, а не остаётся
* закэшированным в <head> с прошлой версии.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { visibleInterval } from '../../../js/utils/visibleInterval.js';
import { DashboardHeader, CommandsDialog, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { StageView } from './stage.js';
import { ControlsPanel } from './controlsPanel.js';
import { MessagesPanel } from './messagesPanel.js';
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
    link.onerror = () => { console.error('[TickerDash:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const all = Promise.all([preloadKit(), ...CSS_FILES.map(loadOneCss)]).then((results) => {
    const ok = results.every(Boolean);
    if (ok) console.log(`[TickerDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[TickerDash:css] часть стилей недоступна');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[TickerDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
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
    const live = pickLive();
    ctx.header.sync(state);
    ctx.stage.evaluate(state, live);
    ctx.controls.render(state, live);
    ctx.messages.render(state);
  } catch (e) {
    console.error('[TickerDash] evaluate провален:', e);
  }
}

function resetWidget() {
  if (!ctx) return;
  try {
    store.resetWidgetToDefaults('ticker');
    ctx.toast.success('Строка сброшена: стандартная лента и оформление пака.');
    console.log('[TickerDash] сброс выполнен');
  } catch (e) {
    console.error('[TickerDash] Сброс не удался:', e);
    ctx.toast.error('Сброс не удался.');
  }
}

function mount(params, state) {
  const root = document.getElementById('tk-main');
  if (!root) return;
  unmount();
  preload();

  const toast = new Toast(document.getElementById('tk-toasts'), { className: 'tk-toast' });
  const commands = new CommandsDialog({ toast, widgetId: 'ticker', title: HEADER_CFG.title, commands: COMMANDS });
  const stage = new StageView({
    store, toast,
    onShow: () => {
      store.updateConfig({ widgets: { ticker: { isActive: true } } });
      toast.success('Строка снова на экране.');
    }
  });
  const header = new DashboardHeader({
    store, toast, cfg: HEADER_CFG,
    onRefresh: () => stage.refresh(),
    onCommands: () => commands.openViaHash(),
    onReset: () => resetWidget()
  });

  ctx = {
    root, toast, header, commands, stage,
    controls: new ControlsPanel({ root, store, toast }),
    messages: new MessagesPanel({ root, store, toast }),
    live: { obs: null, preview: null },
    unsub: null, unsubAction: null, stopTick: null
  };

  header.mount(root);
  commands.mount(root);
  stage.mount(root);
  ctx.controls.mount();
  ctx.messages.mount();

  ctx.unsub = store.subscribe(() => evaluate());
  ctx.unsubAction = store.onAction((action, payload) => {
    if (!ctx || action !== 'TICKER_STATE' || !payload) return;
    const source = payload.source === 'obs' ? 'obs' : 'preview';
    ctx.live[source] = {
      source,
      active: payload.active !== false,
      state: String(payload.state || 'idle'),
      interval: Number(payload.interval) || 60,
      nextAt: Number(payload.nextAt) || 0,
      showStart: Number(payload.showStart) || 0,
      showUntil: Number(payload.showUntil) || 0,
      ts: Number(payload.ts || Date.now())
    };
    evaluate();
  });

  ctx.stopTick = visibleInterval(() => evaluate(), 1000);
  commands.setParam(params);
  evaluate();
  store.broadcastAction('TICKER_REQUEST_STATE', {});
  console.log('[TickerDash] v3 смонтирован (без ритма, лента тег+текст)', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  if ((params?.id || 'player') !== 'ticker') return false;
  ctx.commands.setParam(params);
  evaluate();
  return true;
}

function unmount() {
  if (!ctx) return;
  console.log('[TickerDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.unsubAction) ctx.unsubAction();
  if (ctx.stopTick) ctx.stopTick();
  ctx.header.unmount();
  ctx.commands.unmount();
  ctx.stage.unmount();
  ctx.controls.unmount();
  ctx.messages.unmount();
  ctx = null;
  document.querySelectorAll('iframe#dk-preview-iframe, iframe#tk-preview-iframe').forEach(f => f.remove());
}