/* ФАЙЛ: widgets/emotes/dashboard/Dashboard.js — v1.1 (фикс опечатки в тосте очистки: «Экран очищен») */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { ControlsPanel } from './controlsPanel.js';
import { LogPanel } from './logPanel.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, ic, esc, setText, emotesOf, emotesEnabled, modeOf } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

const RELOAD_GRACE_MS = 9000;
const ROSTER_POLL_MS = 5000;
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
    link.onerror = () => { console.error('[EmotesDash:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const all = Promise.all(CSS_FILES.map(loadOneCss)).then((r) => {
    const ok = r.every(Boolean);
    if (ok) console.log(`[EmotesDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[EmotesDash:css] часть стилей недоступна');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[EmotesDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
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

function obsFresh() { return Boolean(ctx && ctx.live.obs && Date.now() - ctx.live.obs.ts < LIVE_TTL); }
function obsWidgets() { return ctx ? ctx.roster.filter(w => w.source === 'obs') : []; }
function hasObsEmotes() { return obsWidgets().some(w => w.widget === 'emotes'); }
function inGrace() { return Boolean(ctx && Date.now() < ctx.busyUntil); }
function requestRoster() { store.broadcastAction('WIDGET_ROSTER_REQUEST', {}); }

function setBadge(id, cls, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `em-badge ${cls}`;
  el.innerHTML = `<span class="em-badge-dot"></span>${text}`;
}

function renderRoster(state) {
  const el = document.getElementById('em-roster');
  if (!el || !ctx) return;
  const obs = obsWidgets();
  const sig = `${state.serverOnline}|${obs.map(w => w.widget + (w.master ? '*' : '')).join(',')}`;
  if (sig === ctx._rosterSig) return;
  ctx._rosterSig = sig;
  if (!obs.length) {
    const text = !state.serverOnline ? 'Нет связи с сервером лаунчера.' : (inGrace() ? 'Перезапускаю источник…' : 'Получаю список виджетов из OBS…');
    el.innerHTML = `<span class="em-roster-empty">${esc(text)}</span>`;
    return;
  }
  const html = obs.map(w => `<span class="em-roster-chip ${w.widget === 'emotes' ? 'is-emotes' : ''}">${esc(w.widget)}${w.master ? '<em>master</em>' : ''}</span>`).join('');
  el.innerHTML = `<span class="em-roster-label">В OBS сейчас:</span>${html}`;
}

function renderDiag(state) {
  const el = document.getElementById('em-diag');
  if (!el || !ctx) return;
  const online = state.serverOnline;
  const fresh = obsFresh();
  const listed = hasObsEmotes();
  const total = obsWidgets().length;
  let text, level = 'ok';
  if (!online) { text = 'Сервер лаунчера недоступен. Запустите лаунчер через npm start.'; level = 'error'; }
  else if (fresh) { text = 'OBS-виджет на связи. Смайлы из чата летят автоматически; тесты из лаборатории — по выбранному адресату.'; }
  else if (inGrace()) { text = 'Перезапускаю источник в OBS. Первый пакет состояния придёт в течение 5 секунд.'; }
  else if (listed) { text = 'Источник emotes в OBS подключён, ждём первый пакет состояния. Если статус не меняется — «Перезагрузить».'; level = 'warn'; }
  else if (total === 0) { text = 'Реестр виджетов ещё не получен. Откройте OBS со сценами пака или «Авто-настройка OBS» на Дашборде.'; level = 'warn'; }
  else { text = `В OBS живут ${total} виджетов, но «emotes» среди них нет. Нажмите «Починить источник».`; level = 'error'; }
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('is-error', level === 'error');
  el.classList.toggle('is-warn', level === 'warn');
}

function renderStatus(state, live) {
  const c = emotesOf(state);
  const enabled = emotesEnabled(c);
  const online = Boolean(state.serverOnline);
  const mode = live ? live.mode : modeOf(c);
  const active = live ? live.active : 0;
  setBadge('em-badge-server', online ? 'em-badge-live' : 'em-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
  setBadge('em-badge-state', enabled ? 'em-badge-live' : 'em-badge-warn', enabled ? 'НА ЭКРАНЕ' : 'ВЫКЛЮЧЕНЫ');
  setBadge('em-badge-mode', 'em-badge-info', mode === 'fountain' ? 'ФОНТАН' : 'ПУЗЫРИ');
  setBadge('em-badge-source',
    live ? (live.source === 'obs' ? 'em-badge-live' : 'em-badge-info') : 'em-badge-off',
    live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
  setBadge('em-badge-active', active > 0 ? 'em-badge-live' : 'em-badge-info', `${active} В КАДРЕ`);
  const last = live && live.lastBurst ? live.lastBurst : null;
  setText('em-now-title', last ? `${last.user} · ×${last.count}` : (enabled ? 'Ничего не летает' : 'Смайлы выключены'));
  setText('em-now-meta', last ? (last.mode === 'fountain' ? 'Фонтан' : 'Пузыри') : 'Отправьте тест из лаборатории или дождитесь смайлов в чате');
  setText('em-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
  const now = document.getElementById('em-now');
  if (now) now.classList.toggle('is-off', !enabled);
  const clear = document.getElementById('em-clear');
  if (clear) clear.disabled = active <= 0;
  ['em-obs-refresh', 'em-obs-fix'].forEach(id => {
    const b = document.getElementById(id);
    if (b && !b.classList.contains('is-spin')) b.disabled = !online;
  });
  const fix = document.getElementById('em-obs-fix');
  if (fix) fix.classList.toggle('em-btn-primary', !obsFresh() && !inGrace());
}

function evaluate() {
  if (!ctx) return;
  try {
    const state = store.getState();
    const live = pickLive();
    renderDiag(state);
    renderRoster(state);
    renderStatus(state, live);
    ctx.stage.evaluate(state, live);
    ctx.controls.render(state, live);
  } catch (e) {
    console.error('[EmotesDash] evaluate провален:', e);
  }
}

function onClick(e) {
  if (!ctx) return;
  const setBtn = e.target.closest('[data-em-set]');
  if (setBtn) {
    e.preventDefault();
    if (setBtn.getAttribute('data-em-set') === 'mode') ctx.controls.setMode(setBtn.getAttribute('data-em-value'));
    return;
  }
  const btn = e.target.closest('[data-em-act]');
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute('data-em-act');
  const arg = btn.getAttribute('data-arg');
  e.preventDefault();
  switch (act) {
    case 'refresh':
      btn.classList.add('is-spin');
      setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900);
      ctx.stage.refresh();
      ctx.toast.info('Превью перезапущено.');
      return;
    case 'obs-refresh':
      if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
      ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
      ctx._rosterSig = '';
      btn.classList.add('is-spin');
      setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1200);
      store.broadcastAction('SCENES_REFRESH', { widgets: ['emotes'], origin: 'emotes-dash' });
      ctx.toast.info('Перезагружаю источник смайлов в OBS…');
      evaluate();
      return;
    case 'obs-fix':
      if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
      ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
      ctx._rosterSig = '';
      btn.classList.add('is-spin');
      setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1600);
      store.broadcastAction('SCENES_ENSURE', { id: 'emotes', origin: 'emotes-dash' });
      ctx.toast.info('Проверяю и чиню источник смайлов в OBS…');
      evaluate();
      return;
    case 'show': ctx.controls._set({ enabled: true }); ctx.toast.success('Смайлы снова на экране.'); return;
    case 'clear': store.broadcastAction('EMOTES_CLEAR', {}); ctx.toast.info('Экран очищен от смайлов.'); return;
    case 'target': ctx.controls.setTarget(arg); return;
    case 'preset': ctx.controls.sendPreset(arg); return;
    case 'send': ctx.controls.sendDefault(); return;
    case 'storm': ctx.controls.storm(); return;
    case 'max-minus': ctx.controls.stepMax(-1); return;
    case 'max-plus': ctx.controls.stepMax(1); return;
    case 'random': ctx.controls.randomize(); return;
    case 'reset': ctx.controls.reset(); return;
    case 'copy': ctx.controls.copyChip(btn, arg || ''); return;
    case 'log-pause':
    case 'log-clear': ctx.log.handleAction(act); return;
    default: return;
  }
}

function mount(params, state) {
  const root = document.getElementById('em-main');
  if (!root) return;
  unmount();
  preload();
  const toast = new Toast(document.getElementById('em-toasts'), { className: 'em-toast' });
  ctx = {
    root, toast,
    stage: new StageController({ root, store, toast }),
    controls: new ControlsPanel({ root, store, toast }),
    log: new LogPanel({ root, toast }),
    live: { obs: null, preview: null },
    roster: [], seen: new Set(),
    busyUntil: 0, _rosterSig: '', _lastRosterPoll: 0,
    unsub: null, unsubAction: null, tick: null, handlers: {}
  };
  ctx.stage.mount();
  ctx.controls.mount();
  ctx.log.mount();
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
        store.broadcastAction('EMOTES_REQUEST_STATE', {});
        requestRoster();
      }, 1400);
      evaluate();
      return;
    }
    if (!payload) return;
    if (action === 'EMOTES_STATE') {
      const source = payload.source === 'obs' ? 'obs' : 'preview';
      ctx.live[source] = {
        source,
        enabled: payload.enabled !== false,
        mode: payload.mode === 'fountain' ? 'fountain' : 'bubble',
        active: Number(payload.active) || 0,
        spawned: Number(payload.spawned) || 0,
        lastBurst: payload.lastBurst || null,
        master: Boolean(payload.master),
        ts: Number(payload.ts || Date.now())
      };
      if (source === 'obs') ctx.busyUntil = 0;
      evaluate();
      return;
    }
    if (action === 'EMOTES_EVENT') {
      const key = `${payload.source}:${payload.id}`;
      if (ctx.seen.has(key)) return;
      ctx.seen.add(key);
      if (ctx.seen.size > 500) ctx.seen.clear();
      if (payload.source === 'preview' && obsFresh()) return;
      ctx.log.push(payload);
      evaluate();
    }
  });
  ctx.tick = setInterval(() => {
    evaluate();
    const now = Date.now();
    if (now - ctx._lastRosterPoll >= ROSTER_POLL_MS) {
      ctx._lastRosterPoll = now;
      requestRoster();
    }
  }, 1000);
  evaluate();
  store.broadcastAction('EMOTES_REQUEST_STATE', {});
  requestRoster();
  ctx._lastRosterPoll = Date.now();
  console.log('[EmotesDash] v1.1 смонтирован', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  return (params?.id || 'player') === 'emotes';
}

function unmount() {
  if (!ctx) return;
  console.log('[EmotesDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.unsubAction) ctx.unsubAction();
  if (ctx.tick) clearInterval(ctx.tick);
  if (ctx.root && ctx.handlers) {
    ctx.root.removeEventListener('click', ctx.handlers.click);
    ctx.root.removeEventListener('input', ctx.handlers.input);
    ctx.root.removeEventListener('change', ctx.handlers.change);
  }
  ctx.log.unmount();
  ctx.controls.unmount();
  ctx.stage.unmount();
  ctx = null;
  document.querySelectorAll('iframe#em-preview-iframe').forEach(f => f.remove());
}