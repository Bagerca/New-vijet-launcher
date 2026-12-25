// ФАЙЛ: widgets/blur/dashboard/Dashboard.js
/* ФАЙЛ: widgets/blur/dashboard/Dashboard.js — v3
* Оркестратор приватного режима на общем dashboardKit.
* Состав: шапка кита → стенд (scene-режим с моком) → одна панель текстов и цвета.
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2:
*   Маршрут 'preset' удалён вместе с блоком пресетов.
*   loadOneCss сверяет href существующего <link>: при смене CSS_VERSION
*   стиль перезагружается, а не остаётся закэшированным в <head> с прошлой версии.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { DashboardHeader, CommandsDialog, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { StageView } from './stage.js';
import { SettingsPanel } from './settingsPanel.js';
import { CSS_FILES, CSS_TIMEOUT, HEADER_CFG, COMMANDS } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

let ctx = null;
let cssPromise = null;

/* ---------- стили: параллельные <link>, идемпотентно, никогда не реджектится ---------- */
function loadOneCss({ id, href }) {
  return new Promise((resolve) => {
    const existing = document.getElementById(id);
    if (existing) {
      // Версия стиля сменилась — перезагружаем тот же узел, иначе останется старый CSS.
      if (existing.getAttribute('href') !== href) {
        existing.dataset.loaded = '0';
        existing.addEventListener('load', () => resolve(true), { once: true });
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
      console.error('[BlurDash:css] Файл стиля не загрузился:', href);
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
    if (ok) console.log(`[BlurDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[BlurDash:css] часть стилей недоступна — возможен деградированный вид');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => { console.warn(`[BlurDash:css] таймаут ${CSS_TIMEOUT}мс`); resolve(false); }, CSS_TIMEOUT);
  });
  cssPromise = Promise.race([all, guard]).then((ok) => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!ok) cssPromise = null;
    return ok;
  });
  return cssPromise;
}

function evaluate() {
  if (!ctx) return;
  try {
    const state = store.getState();
    ctx.header.sync(state);
    ctx.stage.evaluate(state);
    ctx.settings.render(state);
  } catch (e) {
    console.error('[BlurDash] evaluate провален:', e);
  }
}

/* ---------- единый маршрутизатор кликов панелей ----------
* Кнопки шапки (data-dk-act) и «Скрыть экран» стенда обслуживает сам kit. */
function onClick(e) {
  if (!ctx) return;
  const btn = e.target.closest('[data-bl-act]');
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute('data-bl-act');
  e.preventDefault();
  if (act === 'brand') ctx.settings.brand();
}

function resetWidget() {
  if (!ctx) return;
  try {
    store.resetWidgetToDefaults('blur');
    ctx.toast.success('Заглушка сброшена: фирменные тексты и розовый цвет.');
    console.log('[BlurDash] сброс выполнен');
  } catch (e) {
    console.error('[BlurDash] Сброс не удался:', e);
    ctx.toast.error('Сброс не удался.');
  }
}

/* ---------- жизненный цикл ---------- */
function mount(params, state) {
  const root = document.getElementById('bl-main');
  if (!root) return;
  unmount();
  preload();

  const toast = new Toast(document.getElementById('bl-toasts'), { className: 'bl-toast' });
  const commands = new CommandsDialog({ toast, widgetId: 'blur', title: HEADER_CFG.title, commands: COMMANDS });
  const stage = new StageView({
    store, toast,
    onShow: () => {
      store.updateConfig({ widgets: { blur: { enabled: true } } });
      toast.success('Приватный режим включён — экран скрыт.');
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
    settings: new SettingsPanel({ root, store, toast }),
    unsub: null, handlers: {}
  };

  header.mount(root);
  commands.mount(root);
  stage.mount(root);
  ctx.settings.mount();

  ctx.handlers.click = (e) => onClick(e);
  ctx.handlers.input = (e) => ctx.settings.onInput(e);
  root.addEventListener('click', ctx.handlers.click);
  root.addEventListener('input', ctx.handlers.input);

  ctx.unsub = store.subscribe(() => evaluate());
  commands.setParam(params);
  evaluate();
  console.log('[BlurDash] v3 смонтирован (kit: шапка + стенд с моком + тексты и цвет)', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  if ((params?.id || 'player') !== 'blur') return false;
  ctx.commands.setParam(params);
  evaluate();
  return true;
}

function unmount() {
  if (!ctx) return;
  console.log('[BlurDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.root && ctx.handlers) {
    ctx.root.removeEventListener('click', ctx.handlers.click);
    ctx.root.removeEventListener('input', ctx.handlers.input);
  }
  ctx.header.unmount();
  ctx.commands.unmount();
  ctx.stage.unmount();
  ctx.settings.unmount();
  ctx = null;
  // Стили (bl-css-*) намеренно остаются в <head> — кэш между вкладками против FOUC.
  document.querySelectorAll('iframe#dk-preview-iframe, iframe#bl-preview-iframe').forEach(f => f.remove());
}