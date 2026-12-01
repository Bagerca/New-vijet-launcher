/* ФАЙЛ: widgets/shoutout/dashboard/Dashboard.js — v2 (+ диагностика OBS, реестр виджетов, починка и перезагрузка источника) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { LabPanel } from './labPanel.js';
import { SettingsPanel } from './settingsPanel.js';
import { LogPanel } from './logPanel.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, normalizeHex, fmtInt, esc, setText } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

const RELOAD_GRACE_MS = 9000;
const ROSTER_POLL_MS = 5000;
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
    link.onerror = () => { console.error('[ShoutoutDash:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const all = Promise.all(CSS_FILES.map(loadOneCss)).then((r) => {
    const ok = r.every(Boolean);
    if (ok) console.log(`[ShoutoutDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[ShoutoutDash:css] часть стилей недоступна');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[ShoutoutDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
  cssPromise = Promise.race([all, guard]).then((ok) => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!ok) cssPromise = null;
    return ok;
  });
  return cssPromise;
}

/* ---------- helpers ---------- */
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
function hasObsShoutout() { return obsWidgets().some(w => w.widget === 'shoutout'); }
function inGrace() { return Boolean(ctx && Date.now() < ctx.busyUntil); }

function setBadge(id, cls, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `so-badge ${cls}`;
  el.innerHTML = `<span class="so-badge-dot"></span>${text}`;
}

function requestRoster() { store.broadcastAction('WIDGET_ROSTER_REQUEST', {}); }

/* ---------- диагностика и реестр OBS ---------- */
function renderRoster(state) {
  const el = document.getElementById('so-roster');
  if (!el || !ctx) return;
  const obs = obsWidgets();
  const sig = `${state.serverOnline}|${obs.map(w => w.widget + (w.master ? '*' : '')).join(',')}`;
  if (sig === ctx._rosterSig) return;
  ctx._rosterSig = sig;
  if (!obs.length) {
    const text = !state.serverOnline
      ? 'Нет связи с сервером лаунчера.'
      : (inGrace() ? 'Перезапускаю источник — список обновится через пару секунд…' : 'Получаю список виджетов из OBS…');
    el.innerHTML = `<span class="so-roster-empty">${esc(text)}</span>`;
    return;
  }
  const html = obs.map(w => `
<span class="so-roster-chip ${w.widget === 'shoutout' ? 'is-shoutout' : ''}">${esc(w.widget)}${w.master ? '<em>master</em>' : ''}</span>`).join('');
  el.innerHTML = `<span class="so-roster-label">В OBS сейчас:</span>${html}`;
}

function renderDiag(state) {
  const el = document.getElementById('so-diag');
  if (!el || !ctx) return;
  const online = state.serverOnline;
  const fresh = obsFresh();
  const listed = hasObsShoutout();
  const total = obsWidgets().length;
  let text, level = 'ok';
  if (!online) {
    text = 'Сервер лаунчера недоступен. Запустите лаунчер через npm start — сервер поднимается вместе с ним.';
    level = 'error';
  } else if (fresh) {
    text = ctx.live.obs.lastError
      ? `OBS-виджет на связи, но api.ivr.fi не ответил (${ctx.live.obs.lastError}). Карточка всё равно показывается — с инициалами вместо аватара.`
      : 'OBS-виджет на связи. Нажмите «Тест в OBS» — карточка появится на стриме.';
    if (ctx.live.obs.lastError) level = 'warn';
  } else if (inGrace()) {
    text = 'Перезапускаю источник в OBS. Первый пакет состояния придёт в течение 5 секунд.';
  } else if (listed) {
    text = 'Источник shoutout в OBS подключён, ждём первый пакет состояния (до 5 секунд). Если статус не меняется — нажмите «Перезагрузить» или откройте http://localhost:42069/shoutout/index.html?debug=1.';
    level = 'warn';
  } else if (total === 0) {
    text = 'Реестр виджетов ещё не получен. Откройте OBS со сценами пака; если сцены не созданы — «Авто-настройка OBS» на Дашборде.';
    level = 'warn';
  } else {
    text = `В OBS живут ${total} виджетов, но «shoutout» среди них нет. Нажмите «Починить источник» — он создаст источник, добавит на все сцены, поднимет наверх и включит видимость.`;
    level = 'error';
  }
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('is-error', level === 'error');
  el.classList.toggle('is-warn', level === 'warn');
}

/* ---------- статус-бейджи и полоса «сейчас» ---------- */
function renderStatus(state, live) {
  const online = Boolean(state.serverOnline);
  const cur = live && live.current ? live.current : null;
  const queue = live ? live.queue : 0;
  setBadge('so-badge-server', online ? 'so-badge-live' : 'so-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
  setBadge('so-badge-state', cur ? 'so-badge-live' : 'so-badge-info', cur ? 'В ЭФИРЕ' : 'ОЖИДАНИЕ');
  setBadge('so-badge-source',
    live ? (live.source === 'obs' ? 'so-badge-live' : 'so-badge-info') : 'so-badge-off',
    live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
  setBadge('so-badge-queue', queue > 0 ? 'so-badge-warn' : 'so-badge-info', `ОЧЕРЕДЬ ${queue}`);

  const avatar = document.getElementById('so-now-avatar');
  const fb = document.getElementById('so-now-initials');
  const wrap = document.getElementById('so-now-ic');
  if (cur) {
    const name = cur.displayName || cur.user;
    const initials = String(name).replace(/[^a-zA-Zа-яА-Я0-9]/g, '').substring(0, 2).toUpperCase() || '??';
    if (fb) fb.textContent = initials;
    const url = cur.avatar || '';
    if (avatar && avatar.dataset.src !== url) {
      avatar.dataset.src = url;
      if (url) { avatar.classList.remove('is-broken'); avatar.src = url; }
      else { avatar.removeAttribute('src'); avatar.classList.add('is-broken'); }
    }
    if (wrap) wrap.style.setProperty('--now-accent', normalizeHex(cur.color, '#ff007f'));
  } else {
    if (fb) fb.textContent = '—';
    if (avatar) { avatar.dataset.src = ''; avatar.removeAttribute('src'); avatar.classList.add('is-broken'); }
    if (wrap) wrap.style.setProperty('--now-accent', 'var(--so-ink-3)');
  }
  setText('so-now-title', cur ? (cur.displayName || cur.user) : 'Никого не рекламируем');
  setText('so-now-meta', cur
    ? `${fmtInt(cur.followers)} фолл. · ${cur.category || '—'}`
    : (queue > 0 ? `В очереди ${queue} — загружаем данные…` : 'Отправьте рекомендацию из лаборатории ниже'));
  setText('so-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
  const now = document.getElementById('so-now');
  if (now) {
    now.classList.toggle('is-off', !cur);
    now.style.setProperty('--now-accent', cur ? normalizeHex(cur.color, '#ff007f') : 'var(--so-line-2)');
  }
  const skip = document.getElementById('so-skip');
  if (skip) skip.disabled = !cur;
  const clear = document.getElementById('so-clear-queue');
  if (clear) clear.disabled = queue <= 0;
  ['so-obs-refresh', 'so-obs-fix'].forEach(id => {
    const b = document.getElementById(id);
    if (b && !b.classList.contains('is-spin')) b.disabled = !online;
  });
  const fix = document.getElementById('so-obs-fix');
  if (fix) fix.classList.toggle('so-btn-primary', !obsFresh() && !inGrace());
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
    ctx.lab.render(state, live);
    ctx.settings.render(state);
    ctx.log.setQueue(live ? live.queue : 0);
  } catch (e) {
    console.error('[ShoutoutDash] evaluate провален:', e);
  }
}

/* ---------- единый маршрутизатор кликов ---------- */
function onClick(e) {
  if (!ctx) return;
  const btn = e.target.closest('[data-so-act]');
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute('data-so-act');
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
      store.broadcastAction('SCENES_REFRESH', { widgets: ['shoutout'], origin: 'shoutout-dash' });
      ctx.toast.info('Перезагружаю источник рекламы в OBS…');
      evaluate();
      return;
    case 'obs-fix':
      if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
      ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
      ctx._rosterSig = '';
      btn.classList.add('is-spin');
      setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1600);
      store.broadcastAction('SCENES_ENSURE', { id: 'shoutout', origin: 'shoutout-dash' });
      ctx.toast.info('Проверяю и чиню источник рекламы в OBS…');
      evaluate();
      return;
    case 'skip': store.broadcastAction('SHOUTOUT_SKIP', {}); ctx.toast.info('Текущая рекомендация пропущена.'); return;
    case 'clear-queue': store.broadcastAction('SHOUTOUT_CLEAR', {}); ctx.toast.info('Очередь очищена.'); return;
    case 'target': ctx.lab.setTarget(arg); return;
    case 'preset': ctx.lab.applyPreset(arg); return;
    case 'send': ctx.lab.send(); return;
    case 'send-obs': ctx.lab.sendObs(); return;
    case 'reset': ctx.settings.reset(); return;
    case 'copy': ctx.settings.copyChip(btn, arg || ''); return;
    case 'log-pause':
    case 'log-clear': ctx.log.handleAction(act); return;
    default: return;
  }
}

/* ---------- жизненный цикл ---------- */
function mount(params, state) {
  const root = document.getElementById('so-main');
  if (!root) return;
  unmount();
  preload();
  const toast = new Toast(document.getElementById('so-toasts'), { className: 'so-toast' });
  ctx = {
    root, toast,
    stage: new StageController({ root, store, toast }),
    lab: new LabPanel({ root, store, toast }),
    settings: new SettingsPanel({ root, store, toast }),
    log: new LogPanel({ root, toast }),
    live: { obs: null, preview: null },
    roster: [],
    seen: new Set(),
    busyUntil: 0,
    _rosterSig: '',
    _lastRosterPoll: 0,
    unsub: null, unsubAction: null, tick: null, handlers: {}
  };
  ctx.stage.mount();
  ctx.lab.mount();
  ctx.settings.mount();
  ctx.log.mount();
  const avatar = document.getElementById('so-now-avatar');
  if (avatar) avatar.onerror = () => avatar.classList.add('is-broken');
  ctx.handlers.click = (e) => onClick(e);
  ctx.handlers.input = (e) => ctx.settings.onInput(e);
  ctx.handlers.change = (e) => ctx.settings.onChange(e);
  ctx.handlers.key = (e) => ctx.lab.onKey(e);
  root.addEventListener('click', ctx.handlers.click);
  root.addEventListener('input', ctx.handlers.input);
  root.addEventListener('change', ctx.handlers.change);
  root.addEventListener('keydown', ctx.handlers.key);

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
        store.broadcastAction('SHOUTOUT_REQUEST_STATE', {});
        requestRoster();
      }, 1400);
      evaluate();
      return;
    }
    if (!payload) return;
    if (action === 'SHOUTOUT_STATE') {
      const source = payload.source === 'obs' ? 'obs' : 'preview';
      ctx.live[source] = {
        source,
        playing: Boolean(payload.playing),
        current: payload.current || null,
        queue: Number(payload.queue ?? 0),
        shown: Number(payload.shown ?? 0),
        dropped: Number(payload.dropped ?? 0),
        soundEnabled: payload.soundEnabled !== false,
        master: Boolean(payload.master),
        lastError: payload.lastError || null,
        ts: Number(payload.ts || Date.now())
      };
      if (source === 'obs') ctx.busyUntil = 0;
      evaluate();
      return;
    }
    if (action === 'SHOUTOUT_EVENT') {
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
  }, 2000);
  evaluate();
  store.broadcastAction('SHOUTOUT_REQUEST_STATE', {});
  requestRoster();
  ctx._lastRosterPoll = Date.now();
  console.log('[ShoutoutDash] v2 смонтирован', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  return (params?.id || 'player') === 'shoutout';
}

function unmount() {
  if (!ctx) return;
  console.log('[ShoutoutDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.unsubAction) ctx.unsubAction();
  if (ctx.tick) clearInterval(ctx.tick);
  if (ctx.root && ctx.handlers) {
    ctx.root.removeEventListener('click', ctx.handlers.click);
    ctx.root.removeEventListener('input', ctx.handlers.input);
    ctx.root.removeEventListener('change', ctx.handlers.change);
    ctx.root.removeEventListener('keydown', ctx.handlers.key);
  }
  ctx.log.unmount();
  ctx.settings.unmount();
  ctx.lab.unmount();
  ctx.stage.unmount();
  ctx = null;
  document.querySelectorAll('iframe#so-preview-iframe').forEach(f => f.remove());
}