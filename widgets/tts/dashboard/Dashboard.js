/* ФАЙЛ: widgets/tts/dashboard/Dashboard.js — v3 (диагностика показывает движок и причину завершения фразы) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { ControlsPanel } from './controlsPanel.js';
import { LogPanel } from './logPanel.js';
import { CSS_FILES, CSS_TIMEOUT, LIVE_TTL, ic, esc, setText, ttsOf, ttsEnabled } from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

const RELOAD_GRACE_MS = 9000;
const ROSTER_POLL_MS = 5000;
const FINISH_LABELS = {
  'audio-end': 'аудио доиграло',
  'audio-error': 'аудио не загрузилось',
  'audio-timeout': 'таймаут аудио',
  'audio-play-reject': 'браузер отклонил воспроизведение',
  'audio-create-fail': 'Audio не создан',
  'webspeech-end': 'Web Speech завершил',
  'webspeech-interrupted': 'Web Speech прерван',
  'webspeech-canceled': 'Web Speech отменён',
  'skip': 'пропущено вручную'
};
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
    link.onerror = () => { console.error('[TTSDash:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const all = Promise.all(CSS_FILES.map(loadOneCss)).then((r) => {
    const ok = r.every(Boolean);
    if (ok) console.log(`[TTSDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[TTSDash:css] часть стилей недоступна');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[TTSDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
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
function hasObsTts() { return obsWidgets().some(w => w.widget === 'tts'); }
function inGrace() { return Boolean(ctx && Date.now() < ctx.busyUntil); }
function requestRoster() { store.broadcastAction('WIDGET_ROSTER_REQUEST', {}); }

function setBadge(id, cls, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `tt-badge ${cls}`;
  el.innerHTML = `<span class="tt-badge-dot"></span>${text}`;
}

function renderRoster(state) {
  const el = document.getElementById('tt-roster');
  if (!el || !ctx) return;
  const obs = obsWidgets();
  const sig = `${state.serverOnline}|${obs.map(w => w.widget + (w.master ? '*' : '')).join(',')}`;
  if (sig === ctx._rosterSig) return;
  ctx._rosterSig = sig;
  if (!obs.length) {
    const text = !state.serverOnline ? 'Нет связи с сервером лаунчера.' : (inGrace() ? 'Перезапускаю источник…' : 'Получаю список виджетов из OBS…');
    el.innerHTML = `<span class="tt-roster-empty">${esc(text)}</span>`;
    return;
  }
  const html = obs.map(w => `<span class="tt-roster-chip ${w.widget === 'tts' ? 'is-tts' : ''}">${esc(w.widget)}${w.master ? '<em>master</em>' : ''}</span>`).join('');
  el.innerHTML = `<span class="tt-roster-label">В OBS сейчас:</span>${html}`;
}

function renderDiag(state) {
  const el = document.getElementById('tt-diag');
  if (!el || !ctx) return;
  const online = state.serverOnline;
  const fresh = obsFresh();
  const listed = hasObsTts();
  const total = obsWidgets().length;
  let text, level = 'ok';
  if (!online) { text = 'Сервер лаунчера недоступен. Запустите лаунчер через npm start.'; level = 'error'; }
  else if (fresh) {
    const l = ctx.live.obs;
    const engineLabel = l.engineActive === 'audio' ? 'аудио-движок StreamElements' : 'Web Speech';
    if (l.lastError) {
      text = `OBS на связи, но движок сообщил: ${l.lastError}. Последняя фраза: ${FINISH_LABELS[l.lastFinish] || l.lastFinish || '—'}. Карточка всё равно держится на экране время чтения.`;
      level = 'warn';
    } else {
      text = `OBS-виджет на связи, озвучка идёт через ${engineLabel} (голос ${l.voiceName || 'Maxim'}). Тесты из лаборатории и !tts из чата обрабатываются одинаково.`;
    }
  }
  else if (inGrace()) { text = 'Перезапускаю источник в OBS. Первый пакет состояния придёт в течение 5 секунд.'; }
  else if (listed) { text = 'Источник tts в OBS подключён, ждём первый пакет состояния. Если статус не меняется — «Перезагрузить». Диагностика: http://localhost:42069/tts/index.html?debug=1'; level = 'warn'; }
  else if (total === 0) { text = 'Реестр виджетов ещё не получен. Откройте OBS со сценами пака или «Авто-настройка OBS» на Дашборде.'; level = 'warn'; }
  else { text = `В OBS живут ${total} виджетов, но «tts» среди них нет. Нажмите «Починить источник».`; level = 'error'; }
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('is-error', level === 'error');
  el.classList.toggle('is-warn', level === 'warn');
}

function renderStatus(state, live) {
  const c = ttsOf(state);
  const enabled = ttsEnabled(c);
  const online = Boolean(state.serverOnline);
  const queue = live ? live.queue : 0;
  const playing = Boolean(live && live.playing);
  setBadge('tt-badge-server', online ? 'tt-badge-live' : 'tt-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
  setBadge('tt-badge-state', enabled ? 'tt-badge-live' : 'tt-badge-warn', enabled ? 'TTS ВКЛ' : 'TTS ВЫКЛ');
  setBadge('tt-badge-queue', queue > 0 ? 'tt-badge-warn' : 'tt-badge-info', `ОЧЕРЕДЬ ${queue}`);
  setBadge('tt-badge-source',
    live ? (live.source === 'obs' ? 'tt-badge-live' : 'tt-badge-info') : 'tt-badge-off',
    live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
  const cur = live && live.current ? live.current : null;
  setText('tt-now-title', cur ? `${cur.user}` : (enabled ? 'Тишина в эфире' : 'Озвучка выключена'));
  setText('tt-now-meta', cur ? cur.text : (enabled ? (queue > 0 ? `В очереди ${queue} — загружаем…` : 'Отправьте фразу из лаборатории или дождитесь !tts в чате') : 'Включите мастер-тумблер'));
  setText('tt-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
  const now = document.getElementById('tt-now');
  if (now) now.classList.toggle('is-off', !enabled);
  const icEl = document.getElementById('tt-now-ic');
  if (icEl) {
    const key = playing ? 'on' : 'off';
    if (icEl.dataset.key !== key) {
      icEl.dataset.key = key;
      icEl.innerHTML = playing ? ic('volume') : ic('volumeX');
    }
  }
  const skip = document.getElementById('tt-skip');
  if (skip) skip.disabled = !playing;
  const clear = document.getElementById('tt-clear');
  if (clear) clear.disabled = queue <= 0;
  const stop = document.getElementById('tt-stop');
  if (stop) stop.disabled = !playing && queue <= 0;
  ['tt-obs-refresh', 'tt-obs-fix'].forEach(id => {
    const b = document.getElementById(id);
    if (b && !b.classList.contains('is-spin')) b.disabled = !online;
  });
  const fix = document.getElementById('tt-obs-fix');
  if (fix) fix.classList.toggle('tt-btn-primary', !obsFresh() && !inGrace());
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
    console.error('[TTSDash] evaluate провален:', e);
  }
}

function onClick(e) {
  if (!ctx) return;
  const setBtn = e.target.closest('[data-tt-set]');
  if (setBtn) {
    e.preventDefault();
    ctx.controls.setSegment(setBtn.getAttribute('data-tt-set'), setBtn.getAttribute('data-tt-value'));
    return;
  }
  const btn = e.target.closest('[data-tt-act]');
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute('data-tt-act');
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
      store.broadcastAction('SCENES_REFRESH', { widgets: ['tts'], origin: 'tts-dash' });
      ctx.toast.info('Перезагружаю источник озвучки в OBS…');
      evaluate();
      return;
    case 'obs-fix':
      if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
      ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
      ctx._rosterSig = '';
      btn.classList.add('is-spin');
      setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1600);
      store.broadcastAction('SCENES_ENSURE', { id: 'tts', origin: 'tts-dash' });
      ctx.toast.info('Проверяю и чиню источник озвучки в OBS…');
      evaluate();
      return;
    case 'show': ctx.controls._set({ enabled: true }); ctx.toast.success('TTS снова в эфире.'); return;
    case 'skip': store.broadcastAction('TTS_SKIP', {}); ctx.toast.info('Текущая фраза пропущена.'); return;
    case 'clear': store.broadcastAction('TTS_CLEAR', {}); ctx.toast.info('Очередь очищена.'); return;
    case 'stop': store.broadcastAction('TTS_STOP', {}); ctx.toast.info('Озвучка остановлена.'); return;
    case 'target': ctx.controls.setTarget(arg); return;
    case 'preset': ctx.controls.applyPreset(arg); return;
    case 'send': ctx.controls.send(); return;
    case 'storm': ctx.controls.storm(); return;
    case 'queue-minus': ctx.controls.stepQueue(-1); return;
    case 'queue-plus': ctx.controls.stepQueue(1); return;
    case 'accent': ctx.controls.setAccent(arg); return;
    case 'brand': ctx.controls._set({ accentColor: '#ff4477' }); ctx.toast.info('Цвет возвращён к фирменному.'); return;
    case 'random': ctx.controls.randomize(); return;
    case 'reset': ctx.controls.reset(); return;
    case 'copy': ctx.controls.copyChip(btn, arg || ''); return;
    case 'log-pause':
    case 'log-clear': ctx.log.handleAction(act); return;
    default: return;
  }
}

function mount(params, state) {
  const root = document.getElementById('tt-main');
  if (!root) return;
  unmount();
  preload();
  const toast = new Toast(document.getElementById('tt-toasts'), { className: 'tt-toast' });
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
  ctx.handlers.key = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target && e.target.id === 'tt-lab-text') {
      e.preventDefault();
      ctx.controls.send();
    }
  };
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
        store.broadcastAction('TTS_REQUEST_STATE', {});
        requestRoster();
      }, 1400);
      evaluate();
      return;
    }
    if (!payload) return;
    if (action === 'TTS_STATE') {
      const source = payload.source === 'obs' ? 'obs' : 'preview';
      ctx.live[source] = {
        source,
        enabled: payload.enabled !== false,
        engine: payload.engine || 'auto',
        engineActive: payload.engineActive || null,
        webAvailable: Boolean(payload.webAvailable),
        voices: Number(payload.voices) || 0,
        voiceName: payload.voiceName || null,
        audioOk: payload.audioOk !== false,
        playing: Boolean(payload.playing),
        queue: Number(payload.queue) || 0,
        current: payload.current || null,
        holdLeft: Number(payload.holdLeft) || 0,
        spoken: Number(payload.spoken) || 0,
        dropped: Number(payload.dropped) || 0,
        lastError: payload.lastError || null,
        lastFinish: payload.lastFinish || null,
        master: Boolean(payload.master),
        ts: Number(payload.ts || Date.now())
      };
      if (source === 'obs') ctx.busyUntil = 0;
      evaluate();
      return;
    }
    if (action === 'TTS_EVENT') {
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
  store.broadcastAction('TTS_REQUEST_STATE', {});
  requestRoster();
  ctx._lastRosterPoll = Date.now();
  console.log('[TTSDash] v3 смонтирован', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  return (params?.id || 'player') === 'tts';
}

function unmount() {
  if (!ctx) return;
  console.log('[TTSDash] Размонтирование');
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
  ctx.controls.unmount();
  ctx.stage.unmount();
  ctx = null;
  document.querySelectorAll('iframe#tt-preview-iframe').forEach(f => f.remove());
}