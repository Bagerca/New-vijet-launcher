// widgets/socials/dashboard/Dashboard.js
/* ФАЙЛ: widgets/socials/dashboard/Dashboard.js — v6
* Оркестратор ротатора на общем dashboardKit.
*
* Состав страницы: шапка кита → превью → «Ротация» + список платформ.
* Адресат тестовых действий удалён: SOCIALS_SHOW / SOCIALS_NEXT уходят всем
* экземплярам, а превью дополнительно следует за OBS по телеметрии.
*
* Живая телеметрия SOCIALS_STATE питает акцент стенда, флаг «В ЭФИРЕ»
* в списке платформ и прогресс цикла ротации.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { DashboardHeader, CommandsDialog, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { StageView } from './stage.js';
import { NetworksPanel } from './networksPanel.js';
import { RotationPanel } from './rotationPanel.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, TICK_MS, HEADER_CFG, COMMANDS } from './constants.js';
import { getPlatform, defaultNetworks, legacyPatch } from '../networks.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

let ctx = null;
let cssPromise = null;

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
      console.error('[SocialsDash:css] Файл стиля не загрузился:', href);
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
    if (ok) console.log(`[SocialsDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[SocialsDash:css] часть стилей недоступна — возможен деградированный вид');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => { console.warn(`[SocialsDash:css] таймаут ${CSS_TIMEOUT}мс`); resolve(false); }, CSS_TIMEOUT);
  });
  cssPromise = Promise.race([all, guard]).then((ok) => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!ok) cssPromise = null;
    return ok;
  });
  return cssPromise;
}

/** Живой сигнал: OBS важнее превью. */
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
    ctx.networks.render(state, live);
    ctx.rotation.render(state, live);
  } catch (e) {
    console.error('[SocialsDash] evaluate провален:', e);
  }
}

function showNow(id) {
  if (!ctx) return;
  const p = getPlatform(id);
  store.broadcastAction('SOCIALS_SHOW', { id });
  ctx.toast.success(`${p ? p.title : id} — на превью и на стриме.`);
}

function nextNow() {
  if (!ctx) return;
  store.broadcastAction('SOCIALS_NEXT', {});
  ctx.toast.info('Переключаю на следующую соцсеть.');
}

/** Сброс: дефолты манифеста + пересборка списка и legacy-ключей. */
function resetWidget() {
  if (!ctx) return;
  try {
    store.resetWidgetToDefaults('socials');
    const manifest = store.getState().widgetsManifest.find(w => w.id === 'socials');
    const def = {};
    if (manifest) manifest.controls.forEach(ctrl => { if (ctrl.type !== 'button' && ctrl.key) def[ctrl.key] = ctrl.default; });
    const networks = defaultNetworks(def);
    store.updateConfig({ widgets: { socials: { networks, ...legacyPatch(networks), tiktokHandle: '' } } });
    ctx.toast.success('Ротатор сброшен: Telegram, TikTok и ВКонтакте с дефолтными ссылками.');
    console.log('[SocialsDash] сброс выполнен, платформ:', networks.length);
  } catch (e) {
    console.error('[SocialsDash] Сброс не удался:', e);
    ctx.toast.error('Сброс не удался.');
  }
}

function mount(params, state) {
  const root = document.getElementById('sd-main');
  if (!root) return;
  unmount();
  preload();

  const toast = new Toast(document.getElementById('sd-toasts'), { className: 'sd-toast' });
  const commands = new CommandsDialog({ toast, widgetId: 'socials', title: HEADER_CFG.title, commands: COMMANDS });
  const stage = new StageView({
    store, toast,
    onShow: () => {
      store.updateConfig({ widgets: { socials: { isActive: true } } });
      toast.success('Ротатор снова на экране.');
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
    networks: null, rotation: null,
    live: { obs: null, preview: null },
    unsub: null, unsubAction: null, tick: null
  };

  ctx.networks = new NetworksPanel({ root, store, toast, onShow: showNow });
  ctx.rotation = new RotationPanel({ root, store, toast, onNext: nextNow });

  header.mount(root);
  commands.mount(root);
  stage.mount(root);
  ctx.networks.mount();
  ctx.rotation.mount();

  ctx.unsub = store.subscribe(() => evaluate());
  ctx.unsubAction = store.onAction((action, payload) => {
    if (!ctx || action !== 'SOCIALS_STATE' || !payload) return;
    const source = payload.source === 'obs' ? 'obs' : 'preview';
    ctx.live[source] = {
      source,
      id: payload.id || null,
      index: Number(payload.index ?? -1),
      total: Number(payload.total ?? payload.count ?? 0),
      handle: String(payload.handle || ''),
      interval: Number(payload.interval ?? 30),
      enabled: payload.enabled !== false,
      visible: payload.visible !== false,
      ts: Number(payload.ts || Date.now())
    };
    evaluate();
  });

  ctx.tick = setInterval(() => evaluate(), TICK_MS);

  commands.setParam(params);
  evaluate();
  store.broadcastAction('SOCIALS_REQUEST_STATE', {});
  console.log('[SocialsDash] v6 смонтирован (шапка + превью + ротация + платформы)', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  if ((params?.id || 'player') !== 'socials') return false;
  ctx.commands.setParam(params);
  evaluate();
  return true;
}

function unmount() {
  if (!ctx) return;
  console.log('[SocialsDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.unsubAction) ctx.unsubAction();
  if (ctx.tick) clearInterval(ctx.tick);
  ctx.header.unmount();
  ctx.commands.unmount();
  ctx.stage.unmount();
  ctx.networks.unmount();
  ctx.rotation.unmount();
  ctx = null;
  document.querySelectorAll('iframe#dk-preview-iframe, iframe#sd-preview-iframe').forEach(f => f.remove());
}