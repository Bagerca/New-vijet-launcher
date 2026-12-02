/* ФАЙЛ: widgets/media/dashboard/Dashboard.js — v7 (показывает результат последней команды !media из чата) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { setHashParams } from '../../../js/utils/hashParams.js';
import { DashboardHeader, CommandsDialog, DashboardStage, preloadKit } from '../../shared/dashboardKit/index.js';
import { renderTemplate } from './template.js';
import { LibraryController, normalizeCover, youTubeId, mediaLookup } from './library.js';
import { ControlsController } from './controls.js';
import { EditorController } from './editor.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, COMMANDS, HEADER_CFG, STAGE_CFG, setText, mediaOf, mediaActive, customOf } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

const KIND_LABELS = { game: 'ИГРА', series: 'КИНО / СЕРИАЛ', youtube: 'YOUTUBE', none: '—' };
let ctx = null;
const titleCache = new Map();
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

function pickLive() {
if (!ctx) return null;
const now = Date.now();
const { obs, preview } = ctx.live;
if (obs && now - obs.ts < LIVE_TTL) return obs;
if (preview && now - preview.ts < LIVE_TTL) return preview;
return null;
}

async function resolveYouTubeTitle(id) {
if (!id) return null;
if (titleCache.has(id)) return titleCache.get(id);
titleCache.set(id, null);
try {
const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`);
if (!res.ok) throw new Error('HTTP ' + res.status);
const data = await res.json();
const value = { title: data.title || null, author: data.author_name || null };
titleCache.set(id, value);
if (ctx) evaluate();
return value;
} catch (e) { console.warn('[MediaDash] название видео не получено:', e && e.message); return null; }
}

function renderStatus(state, live) {
const c = mediaOf(state);
const active = mediaActive(c);
const cover = document.getElementById('md-now-cover');
const fallback = document.getElementById('md-now-fallback');
const look = mediaLookup(state);
let title = 'Ничего не выбрано', meta = 'Выберите игру или вставьте ссылку', kind = 'none', initials = '??', coverUrl = null;
if (look.kind === 'youtube') {
const cached = titleCache.get(look.vid);
title = (cached && cached.title) || `YouTube · ${look.vid}`;
meta = (cached && cached.author) || 'Реакция на видео';
kind = 'youtube'; coverUrl = `https://img.youtube.com/vi/${look.vid}/mqdefault.jpg`; initials = 'YT';
if (!titleCache.has(look.vid)) resolveYouTubeTitle(look.vid);
} else if (look.entry) {
title = look.entry.title;
meta = look.entry.meta.filter(Boolean).join(' · ');
kind = look.entry.type; coverUrl = normalizeCover(look.entry.cover);
initials = String(look.entry.title || '??').substring(0, 2).toUpperCase();
} else if (c.libId) { title = String(c.libId).toUpperCase(); meta = 'Нет в библиотеке — будет заглушка'; kind = 'game'; }
if (live) { if (live.title) title = live.title; if (live.meta) meta = live.meta; if (live.kind && KIND_LABELS[live.kind]) kind = live.kind; }
setText('md-now-title', title);
setText('md-now-meta', meta || '—');
setText('md-now-source', active ? (KIND_LABELS[kind] || '—') : 'СКРЫТА');
setText('md-now-live', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
if (fallback) fallback.textContent = initials;
if (cover) {
const key = coverUrl || '';
if (cover.dataset.src !== key) { cover.dataset.src = key; if (key) { cover.classList.remove('is-broken'); cover.src = key; } else { cover.removeAttribute('src'); cover.classList.add('is-broken'); } }
}
const strip = document.getElementById('md-now');
if (strip) strip.classList.toggle('is-off', !active);
}

/** Живая строка результата последней команды !media: видно, что чат дошёл до виджета. */
function renderCommand(live) {
const el = document.getElementById('md-cmd-line');
if (!el) return;
const lc = live && live.lastCommand ? live.lastCommand : null;
if (!lc) {
el.className = 'md-yt-note';
el.textContent = 'Команд ещё не было. Напишите !media cs2 в чат от модератора или стримера — результат появится здесь.';
return;
}
const age = Math.max(0, Math.round((Date.now() - Number(lc.ts || Date.now())) / 1000));
const who = lc.user ? ` от ${lc.user}` : '';
if (lc.ok) {
el.className = 'md-yt-id';
el.textContent = `✓ ${lc.text}${who} → ${lc.result || 'применено'} · ${age} с назад`;
} else {
el.className = 'md-yt-note is-error';
el.textContent = `✕ ${lc.text}${who} → ${lc.reason || 'не распознано'} · ${age} с назад`;
}
}

function evaluate() {
if (!ctx) return;
try {
const state = store.getState();
const live = pickLive();
renderStatus(state, live);
renderCommand(live);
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
ctx = { root, toast, header, commands, editor, stage, controls, library, live: { obs: null, preview: null }, unsub: null, unsubAction: null, tick: null };
header.mount(root);
commands.mount(root);
editor.mount(root);
stage.mount(root);
controls.mount();
library.mount();
ctx.unsub = store.subscribe(() => evaluate());
ctx.unsubAction = store.onAction((action, payload) => {
if (!ctx || action !== 'MEDIA_STATE' || !payload) return;
const source = payload.source === 'obs' ? 'obs' : 'preview';
ctx.live[source] = {
source, active: payload.active !== false, kind: String(payload.kind || 'none'),
title: String(payload.title || ''), meta: String(payload.meta || ''),
lastCommand: payload.lastCommand || null,
ts: Number(payload.ts || Date.now())
};
evaluate();
});
ctx.tick = setInterval(() => evaluate(), 2000);
commands.setParam(params);
editor.setParam(params);
evaluate();
store.broadcastAction('MEDIA_REQUEST_STATE', {});
console.log('[MediaDash] v7 смонтирован (kit + editor + команды чата)', params);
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
if (ctx.unsubAction) ctx.unsubAction();
if (ctx.tick) clearInterval(ctx.tick);
ctx.header.unmount();
ctx.commands.unmount();
ctx.editor.unmount();
ctx.stage.unmount();
ctx.controls.unmount();
ctx.library.unmount();
ctx = null;
document.querySelectorAll('iframe#dk-preview-iframe, iframe#md-preview-iframe').forEach(f => f.remove());
}