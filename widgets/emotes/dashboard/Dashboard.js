// ФАЙЛ: widgets/emotes/dashboard/Dashboard.js
/* ФАЙЛ: widgets/emotes/dashboard/Dashboard.js — v3
* Оркестратор «Летящих смайлов» на общем dashboardKit.
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2:
*   Блок «Связь с OBS» удалён со страницы, поэтому из оркестратора ушли
*   renderDiag / renderRoster / renderObsButtons, push-реестр WIDGET_ROSTER,
*   grace-период и подписка на SCENES_*_RESULT — потребителей больше нет.
*   Перезапуск превью живёт в шапке кита; состояние связи сообщает laboratorio.
*
* СОХРАНЕНО: шапка/стенд/модалка команд кита, EMOTES_STATE (HUD, очистка,
* акцент стенда, строка лаборатории), visibleInterval-тик только на видимом
* окне, полный unmount без утечек таймеров и слушателей.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { visibleInterval } from '../../../js/utils/visibleInterval.js';
import { DashboardHeader, CommandsDialog, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { StageView } from './stage.js';
import { LabPanel } from './labPanel.js';
import { BehaviorPanel } from './behaviorPanel.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, HEADER_CFG, COMMANDS } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

let ctx = null;
let cssPromise = null;

/* ---------- стили: параллельные <link>, идемпотентно, никогда не реджектится ---------- */
function loadOneCss({ id, href }) {
  return new Promise((resolve) => {
    const existing = document.getElementById(id);
    if (existing) {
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
      console.error('[EmotesDash:css] Файл стиля не загрузился:', href);
      link.remove();
      resolve(false);
    };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const all = Promise.all([preloadKit(), ...CSS_FILES.map(loadOneCss)]).then((results) => {
    const ok = results.every(Boolean);
    if (ok) console.log(`[EmotesDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[EmotesDash:css] часть стилей недоступна — возможен деградированный вид');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => { console.warn(`[EmotesDash:css] таймаут ${CSS_TIMEOUT}мс`); resolve(false); }, CSS_TIMEOUT);
  });
  cssPromise = Promise.race([all, guard]).then((ok) => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!ok) cssPromise = null;
    return ok;
  });
  return cssPromise;
}

/* ---------- живой сигнал: OBS важнее превью ---------- */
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
    ctx.behavior.render(state, live);
    ctx.lab.render(state, live);
  } catch (e) {
    console.error('[EmotesDash] evaluate провален:', e);
  }
}

/* ---------- единый маршрутизатор кликов панелей ----------
* Кнопки шапки (data-dk-act) и «Показать на экране» стенда обслуживает сам kit. */
function onClick(e) {
  if (!ctx) return;
  const setBtn = e.target.closest('[data-em-set]');
  if (setBtn) {
    e.preventDefault();
    if (setBtn.getAttribute('data-em-set') === 'mode') ctx.behavior.setMode(setBtn.getAttribute('data-em-value'));
    return;
  }
  const btn = e.target.closest('[data-em-act]');
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute('data-em-act');
  const arg = btn.getAttribute('data-arg');
  e.preventDefault();
  switch (act) {
    case 'clear': ctx.behavior.clearScreen(); return;
    case 'target': ctx.lab.setTarget(arg); return;
    case 'preset': ctx.lab.sendPreset(arg); return;
    case 'storm': ctx.lab.storm(); return;
    case 'max-minus': ctx.behavior.stepMax(-1); return;
    case 'max-plus': ctx.behavior.stepMax(1); return;
    default: return;
  }
}

function resetWidget() {
  if (!ctx) return;
  try {
    store.resetWidgetToDefaults('emotes');
    ctx.toast.success('Смайлы сброшены: режим «Пузыри», лимит 20, фирменное оформление.');
    console.log('[EmotesDash] сброс выполнен');
  } catch (e) {
    console.error('[EmotesDash] Сброс не удался:', e);
    ctx.toast.error('Сброс не удался.');
  }
}

/* ---------- жизненный цикл ---------- */
function mount(params, state) {
  const root = document.getElementById('em-main');
  if (!root) return;
  unmount();
  preload();

  const toast = new Toast(document.getElementById('em-toasts'), { className: 'em-toast' });
  const commands = new CommandsDialog({ toast, widgetId: 'emotes', title: HEADER_CFG.title, commands: COMMANDS });
  const stage = new StageView({
    store, toast,
    onShow: () => {
      store.updateConfig({ widgets: { emotes: { enabled: true } } });
      toast.success('Смайлы снова на экране.');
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
    behavior: new BehaviorPanel({ root, store, toast }),
    lab: new LabPanel({ root, store, toast }),
    live: { obs: null, preview: null },
    unsub: null, unsubAction: null, stopTick: null, handlers: {}
  };

  header.mount(root);
  commands.mount(root);
  stage.mount(root);
  ctx.behavior.mount();
  ctx.lab.mount();

  ctx.handlers.click = (e) => onClick(e);
  root.addEventListener('click', ctx.handlers.click);

  ctx.unsub = store.subscribe(() => evaluate());
  ctx.unsubAction = store.onAction((action, payload) => {
    if (!ctx || action !== 'EMOTES_STATE' || !payload) return;
    const source = payload.source === 'obs' ? 'obs' : 'preview';
    ctx.live[source] = {
      source,
      enabled: payload.enabled !== false,
      mode: payload.mode === 'fountain' ? 'fountain' : 'bubble',
      active: Number(payload.active) || 0,
      master: Boolean(payload.master),
      ts: Number(payload.ts || Date.now())
    };
    evaluate();
  });

  ctx.stopTick = visibleInterval(() => evaluate(), 1000);
  commands.setParam(params);
  evaluate();
  store.broadcastAction('EMOTES_REQUEST_STATE', {});
  console.log('[EmotesDash] v3 смонтирован (kit: шапка + превью + режим + лаборатория, без блока OBS)', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  if ((params?.id || 'player') !== 'emotes') return false;
  ctx.commands.setParam(params);
  evaluate();
  return true;
}

function unmount() {
  if (!ctx) return;
  console.log('[EmotesDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.unsubAction) ctx.unsubAction();
  if (ctx.stopTick) ctx.stopTick();
  if (ctx.root && ctx.handlers && ctx.handlers.click) {
    ctx.root.removeEventListener('click', ctx.handlers.click);
  }
  ctx.header.unmount();
  ctx.commands.unmount();
  ctx.stage.unmount();
  ctx.behavior.unmount();
  ctx.lab.unmount();
  ctx = null;
  // Стили (em-css-*) намеренно остаются в <head> — кэш между вкладками против FOUC.
  document.querySelectorAll('iframe#dk-preview-iframe, iframe#em-preview-iframe').forEach(f => f.remove());
}