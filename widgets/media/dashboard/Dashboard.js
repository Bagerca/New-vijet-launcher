// widgets/media/dashboard/Dashboard.js
/* ФАЙЛ: widgets/media/dashboard/Dashboard.js — v8
* Полоса «сейчас на экране» под превью и блок «Команды чата» удалены:
* превью показывает карточку само, а команды открываются кнопкой в шапке.
* Вместе с ними убраны опрос oEmbed за названием и подписка на MEDIA_STATE —
* в интерфейсе больше нет потребителей этих данных.
*/
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { setHashParams } from '../../../js/utils/hashParams.js';
import { DashboardHeader, CommandsDialog, DashboardStage, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { LibraryController } from './library.js';
import { ControlsController } from './controls.js';
import { EditorController } from './editor.js';
import { CSS_FILES, CSS_TIMEOUT, COMMANDS, HEADER_CFG, STAGE_CFG, mediaOf, mediaActive, customOf } from './constants.js';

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
    link.id = id; link.rel = 'stylesheet'; link.href = href; link.dataset.loaded = '0';
    link.onload = () => { link.dataset.loaded = '1'; resolve(true); };
    link.onerror = () => { console.error('[MediaDash:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const loadAll = Promise.all([preloadKit(), ...CSS_FILES.map(loadOneCss)]).then((r) => {
    const ok = r.every(Boolean);
    if (ok) console.log(`[MediaDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[MediaDash:css] часть стилей недоступна');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[MediaDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
  cssPromise = Promise.race([loadAll, guard]).then((ok) => { if (timer) { clearTimeout(timer); timer = null; } if (!ok) cssPromise = null; return ok; });
  return cssPromise;
}

function evaluate() {
  if (!ctx) return;
  try {
    const state = store.getState();
    ctx.header.sync(state);
    ctx.stage.evaluate(mediaActive(mediaOf(state)));
    ctx.controls.evaluate(state);
    ctx.library.render(state);
  } catch (e) { console.error('[MediaDash] evaluate провален:', e); }
}

function deleteCustom(id) {
  const state = store.getState();
  const custom = customOf(state);
  const entry = custom.find(c => c.id === id);
  if (!entry) return;
  const next = custom.filter(c => c.id !== id);
  const patch = { custom: next };
  const c = mediaOf(state);
  if (!String(c.ytLink || '').trim() && String(c.libId || '').toLowerCase() === id) { patch.libId = ''; patch.isActive = false; }
  store.updateConfig({ widgets: { media: patch } });
  if (entry.cover && String(entry.cover).startsWith('/data/covers/custom/')) {
    const a = window.obsAPI; if (a && typeof a.deleteMediaCover === 'function') { try { a.deleteMediaCover(entry.cover); } catch (e) {} }
  }
  ctx.toast.success(`Карточка «${entry.title}» удалена.`);
  console.log('[MediaDash] удалена своя карточка:', id);
}

function resetWidget() {
  store.resetWidgetToDefaults('media');
  const input = document.getElementById('md-yt-input');
  if (input) input.value = '';
  if (ctx && ctx.controls) ctx.controls._previewLink('');
  ctx.toast.success('Настройки карточки сброшены. Свои карточки сохранены.');
}

function mount(params, state) {
  const root = document.getElementById('md-main');
  if (!root) return;
  unmount();
  preload();

  const toast = new Toast(document.getElementById('md-toasts'), { className: 'md-toast' });
  const commands = new CommandsDialog({ toast, widgetId: 'media', title: HEADER_CFG.title, commands: COMMANDS });
  const editor = new EditorController({ store, toast, widgetId: 'media' });
  const stage = new DashboardStage({
    store, toast,
    cfg: { ...STAGE_CFG, onShow: () => { store.updateConfig({ widgets: { media: { isActive: true } } }); toast.success('Карточка снова на экране.'); } }
  });
  const header = new DashboardHeader({
    store, toast, cfg: HEADER_CFG,
    onRefresh: () => stage.refresh(),
    onCommands: () => commands.openViaHash(),
    onReset: () => resetWidget()
  });
  const controls = new ControlsController({ root, store, toast });
  const library = new LibraryController({
    root, store, toast, params,
    onPick: (id, entry) => { store.updateConfig({ widgets: { media: { libId: id, ytLink: '', isActive: true } } }); toast.success(`На экране: ${entry ? entry.title : id}`); },
    onHash: (updates) => setHashParams({ ...updates, id: 'media' }),
    onCreate: (draft) => editor.openViaHash(null, draft),
    onEdit: (id) => editor.openViaHash(id, ''),
    onDelete: (id) => deleteCustom(id)
  });

  ctx = { root, toast, header, commands, editor, stage, controls, library, unsub: null };

  header.mount(root);
  commands.mount(root);
  editor.mount(root);
  stage.mount(root);
  controls.mount();
  library.mount();

  ctx.unsub = store.subscribe(() => evaluate());

  commands.setParam(params);
  editor.setParam(params);
  evaluate();
  console.log('[MediaDash] v8 смонтирован (шапка + превью + библиотека)', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  if ((params?.id || 'player') !== 'media') return false;
  ctx.library.setParams(params);
  ctx.commands.setParam(params);
  ctx.editor.setParam(params);
  evaluate();
  return true;
}

function unmount() {
  if (!ctx) return;
  console.log('[MediaDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  ctx.header.unmount();
  ctx.commands.unmount();
  ctx.editor.unmount();
  ctx.stage.unmount();
  ctx.controls.unmount();
  ctx.library.unmount();
  ctx = null;
  document.querySelectorAll('iframe#dk-preview-iframe, iframe#md-preview-iframe').forEach(f => f.remove());
}