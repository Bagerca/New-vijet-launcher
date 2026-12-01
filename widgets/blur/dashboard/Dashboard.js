/* ФАЙЛ: widgets/blur/dashboard/Dashboard.js — v1 (оркестратор: CSS-first, hero-пульт, телеметрия, жизненный цикл) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { SettingsPanel } from './settingsPanel.js';
import {
  CSS_FILES, CSS_TIMEOUT, LIVE_TTL, BRAND_ACCENT,
  ic, isTrue, normalizeHex, blurOf, blurEnabled, blurTitle, blurSubtitle, setText
} from './constants.js';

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
      console.error(`[BlurDash:css] Файл стиля не загрузился: ${href}`);
      link.remove();
      resolve(false);
    };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  console.log('[BlurDash:css] preload: параллельная загрузка стилей...');
  const loadAll = Promise.all(CSS_FILES.map(loadOneCss)).then((results) => {
    const ok = results.every(Boolean);
    if (ok) console.log(`[BlurDash:css] Стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[BlurDash:css] Часть стилей недоступна — возможен деградированный вид.');
    return ok;
  });
  let guardTimer = null;
  const guard = new Promise((resolve) => {
    guardTimer = setTimeout(() => {
      console.warn(`[BlurDash:css] Таймаут ${CSS_TIMEOUT}мс — рендерим без ожидания стилей.`);
      resolve(false);
    }, CSS_TIMEOUT);
  });
  cssPromise = Promise.race([loadAll, guard]).then((ok) => {
    if (guardTimer) { clearTimeout(guardTimer); guardTimer = null; }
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

function setBadge(id, cls, text) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `bl-badge ${cls}`;
  el.innerHTML = `<span class="bl-badge-dot"></span>${text}`;
}

/* ---------- hero-пульт: единственный мастер-контрол ---------- */
function renderHero(state) {
  const enabled = blurEnabled(blurOf(state));
  const btn = document.getElementById('bl-hero');
  if (btn) {
    btn.classList.toggle('is-on', enabled);
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    btn.title = enabled ? 'Вернуть эфир — убрать заглушку' : 'Скрыть экран приватной заглушкой';
  }
  const icEl = document.getElementById('bl-hero-ic');
  if (icEl && icEl.dataset.state !== String(enabled)) {
    icEl.dataset.state = String(enabled);
    icEl.innerHTML = enabled ? ic('eye') : ic('lock');
  }
  setText('bl-hero-title', enabled ? 'ВЕРНУТЬ ЭФИР' : 'СКРЫТЬ ЭКРАН');
  setText('bl-hero-sub', enabled
    ? 'Заглушка на экране. Нажмите, чтобы вернуть трансляцию'
    : 'Один клик — и зрители увидят заглушку вместо сцены');
  setText('bl-hero-note', enabled
    ? 'Экран закрыт для зрителей. Вернуть эфир: кнопка выше или команда !blur off.'
    : 'Команда из чата: !blur on (алиас !блюр). Состояние синхронизируется с OBS мгновенно.');
}

function togglePrivacy() {
  if (!ctx) return;
  const next = !blurEnabled(blurOf(store.getState()));
  try {
    store.updateConfig({ widgets: { blur: { enabled: next } } });
    const btn = document.getElementById('bl-hero');
    if (btn) {
      btn.classList.remove('is-hit');
      void btn.offsetWidth;
      btn.classList.add('is-hit');
    }
    ctx.toast.show(
      next ? 'Приватный режим включён — экран скрыт.' : 'Эфир открыт — заглушка убрана.',
      next ? 'info' : 'success'
    );
    console.log(`[BlurDash] Приватный режим → ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
  } catch (e) {
    console.error('[BlurDash] Переключение не удалось:', e);
    ctx.toast.error('Не удалось переключить приватный режим.');
  }
}

/* ---------- статус-бейджи и полоса «сейчас» ---------- */
function renderStatus(state, live) {
  const c = blurOf(state);
  const cfgEnabled = blurEnabled(c);
  const shownEnabled = live ? live.enabled : cfgEnabled;
  const online = Boolean(state.serverOnline);
  const accent = normalizeHex(live ? live.accentColor : c.accentColor, BRAND_ACCENT);
  const title = live ? live.title : blurTitle(c);
  const subtitle = live ? live.subtitle : blurSubtitle(c);

  setBadge('bl-badge-server', online ? 'bl-badge-live' : 'bl-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
  setBadge('bl-badge-mode', cfgEnabled ? 'bl-badge-hot' : 'bl-badge-live', cfgEnabled ? 'ПРИВАТ ВКЛ' : 'ЭФИР ОТКРЫТ');
  setBadge('bl-badge-source',
    live ? (live.source === 'obs' ? 'bl-badge-live' : 'bl-badge-info') : 'bl-badge-off',
    live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

  const icEl = document.getElementById('bl-now-ic');
  if (icEl) {
    const key = shownEnabled ? 'on' : 'off';
    if (icEl.dataset.key !== key) {
      icEl.dataset.key = key;
      icEl.innerHTML = shownEnabled ? ic('lock') : ic('eye');
    }
    icEl.style.setProperty('--now-accent', shownEnabled ? accent : 'var(--bl-ink-3)');
  }
  setText('bl-now-title', shownEnabled ? (title || 'Без заголовка') : 'Эфир открыт');
  setText('bl-now-meta', shownEnabled ? (subtitle || 'Без подзаголовка') : 'Заглушка выключена — сцена видна зрителям');
  setText('bl-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

  const now = document.getElementById('bl-now');
  if (now) {
    now.classList.toggle('is-off', !shownEnabled);
    now.style.setProperty('--now-accent', accent);
  }
}

function evaluate() {
  if (!ctx) return;
  try {
    const state = store.getState();
    const live = pickLive();
    renderStatus(state, live);
    renderHero(state);
    ctx.stage.evaluate(state, live);
    ctx.settings.render(state);
  } catch (e) {
    console.error('[BlurDash] evaluate провален:', e);
  }
}

/* ---------- единый маршрутизатор кликов ---------- */
function onClick(e) {
  if (!ctx) return;
  const btn = e.target.closest('[data-bl-act]');
  if (!btn || btn.disabled) return;
  const act = btn.getAttribute('data-bl-act');
  const arg = btn.getAttribute('data-arg');
  e.preventDefault();
  switch (act) {
    case 'toggle': togglePrivacy(); return;
    case 'refresh':
      btn.classList.add('is-spin');
      setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900);
      ctx.stage.refresh();
      ctx.toast.info('Превью перезапущено.');
      return;
    case 'brand': ctx.settings.brand(); return;
    case 'preset': ctx.settings.preset(arg); return;
    case 'reset': ctx.settings.reset(); return;
    case 'copy': ctx.settings.copyChip(btn, arg || ''); return;
    default: return;
  }
}

/* ---------- жизненный цикл ---------- */
function mount(params, state) {
  const root = document.getElementById('bl-main');
  if (!root) return;
  unmount();
  preload();
  const toast = new Toast(document.getElementById('bl-toasts'), { className: 'bl-toast' });
  ctx = {
    root, toast,
    stage: new StageController({ root, store, toast }),
    settings: new SettingsPanel({ root, store, toast }),
    live: { obs: null, preview: null },
    unsub: null, unsubAction: null, tick: null, handlers: {}
  };
  ctx.stage.mount();
  ctx.settings.mount();
  ctx.handlers.click = (e) => onClick(e);
  ctx.handlers.input = (e) => ctx.settings.onInput(e);
  ctx.handlers.change = (e) => ctx.settings.onChange(e);
  root.addEventListener('click', ctx.handlers.click);
  root.addEventListener('input', ctx.handlers.input);
  root.addEventListener('change', ctx.handlers.change);

  ctx.unsub = store.subscribe(() => evaluate());
  ctx.unsubAction = store.onAction((action, payload) => {
    if (!ctx || action !== 'BLUR_STATE' || !payload) return;
    const source = payload.source === 'obs' ? 'obs' : 'preview';
    ctx.live[source] = {
      source,
      enabled: isTrue(payload.enabled),
      title: String(payload.title ?? ''),
      subtitle: String(payload.subtitle ?? ''),
      accentColor: normalizeHex(payload.accentColor, BRAND_ACCENT),
      ts: Number(payload.ts || Date.now())
    };
    evaluate();
  });

  ctx.tick = setInterval(() => evaluate(), 2000);
  evaluate();
  store.broadcastAction('BLUR_REQUEST_STATE', {});
  console.log('[BlurDash] v1 смонтирован', params);
}

function onParamsChange(params) {
  if (!ctx) return false;
  return (params?.id || 'player') === 'blur';
}

function unmount() {
  if (!ctx) return;
  console.log('[BlurDash] Размонтирование');
  if (ctx.unsub) ctx.unsub();
  if (ctx.unsubAction) ctx.unsubAction();
  if (ctx.tick) clearInterval(ctx.tick);
  if (ctx.root && ctx.handlers) {
    ctx.root.removeEventListener('click', ctx.handlers.click);
    ctx.root.removeEventListener('input', ctx.handlers.input);
    ctx.root.removeEventListener('change', ctx.handlers.change);
  }
  ctx.settings.unmount();
  ctx.stage.unmount();
  ctx = null;
  // Стили (bl-css-*) намеренно остаются в <head> — кэш между вкладками против FOUC.
  document.querySelectorAll('iframe#bl-preview-iframe').forEach(f => f.remove());
}