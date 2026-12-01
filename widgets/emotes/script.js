/* ФАЙЛ: widgets/emotes/script.js — v2 (телеметрия EMOTES_STATE, target-адресация, clear, расширенный тюнинг, debug-автотест) */
import { WidgetCore } from '../shared/WidgetCore.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const MAX_GLOBAL_EMOTES = 100;
const TEST_EMOTE = (id, count, name) => ({ url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/3.0`, count, name });

const DEFAULTS = { enabled: true, mode: 'bubble', maxEmotes: 20, size: 100, speed: 100, glow: 60, blur: 40, sway: 60 };
const LIMITS = { maxEmotes: [1, 40], size: [60, 200], speed: [50, 200], glow: [0, 100], blur: [0, 100], sway: [0, 100] };

function isTrue(v) { return v === true || String(v) === 'true'; }
function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }

function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  const n = (k) => clampInt(c[k], LIMITS[k][0], LIMITS[k][1], DEFAULTS[k]);
  return {
    enabled: c.enabled === undefined ? DEFAULTS.enabled : isTrue(c.enabled),
    mode: c.mode === 'fountain' ? 'fountain' : 'bubble',
    maxEmotes: n('maxEmotes'), size: n('size'), speed: n('speed'),
    glow: n('glow'), blur: n('blur'), sway: n('sway')
  };
}

const Dbg = {
  el: null,
  init() {
    if (!DEBUG) return;
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.9);border:1px solid #00ff66;color:#00ff66;font:700 12px/1.5 monospace;pointer-events:none;max-width:640px;';
    document.body.appendChild(this.el);
    this.set('загрузка…');
  },
  set(t) { if (this.el) this.el.textContent = `EMOTES ${SOURCE} · ${t}`; }
};

const AppEmotes = {
  container: document.getElementById('emotes-container'),
  config: normalize({}),
  activeEmotesCount: 0,
  spawned: 0,
  dropped: 0,
  bursts: 0,
  lastBurst: null,
  seen: new Set(),
  _lastReport: 0,
  _reportTimer: null,

  applyConfig(raw) {
    this.config = normalize(raw);
    const c = this.config;
    const root = document.documentElement;
    root.style.setProperty('--em-glow', (c.glow / 100).toFixed(2));
    root.style.setProperty('--em-sway', (c.sway / 100).toFixed(2));
    if (!c.enabled) this.clear(true);
    this.report();
    this.debug();
  },

  debug() {
    if (!DEBUG) return;
    const c = this.config;
    Dbg.set(`enabled=${c.enabled} mode=${c.mode} active=${this.activeEmotesCount} spawned=${this.spawned} master=${WidgetCore.isMaster} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'}`);
  },

  clear(silent) {
    if (this.container) this.container.innerHTML = '';
    this.activeEmotesCount = 0;
    if (!silent) console.log(`[Emotes:${SOURCE}] Экран очищен`);
    this.report();
    this.debug();
  },

  spawn(emotesList, meta = {}) {
    if (!this.config.enabled || !Array.isArray(emotesList) || emotesList.length === 0 || !this.container) return 0;
    if (this.activeEmotesCount >= MAX_GLOBAL_EMOTES) { this.dropped++; this.report(); return 0; }
    const c = this.config;
    const sizeF = c.size / 100;
    const speedF = c.speed / 100;
    const blurF = c.blur / 100;
    let spawned = 0;
    let delayIndex = 0;
    const names = [];
    const fragment = document.createDocumentFragment();
    for (const emote of emotesList) {
      const count = Math.max(1, parseInt(emote.count, 10) || 1);
      if (emote.name) names.push(emote.name);
      for (let i = 0; i < count; i++) {
        if (spawned >= c.maxEmotes || this.activeEmotesCount >= MAX_GLOBAL_EMOTES) { this.dropped++; break; }
        this.createEmoteDOM(emote.url, delayIndex, fragment, sizeF, speedF, blurF);
        spawned++; delayIndex++;
      }
      if (spawned >= c.maxEmotes || this.activeEmotesCount >= MAX_GLOBAL_EMOTES) break;
    }
    this.container.appendChild(fragment);
    if (spawned > 0) {
      this.spawned += spawned;
      this.bursts++;
      this.lastBurst = { user: meta.user || 'Чат', count: spawned, mode: c.mode, ts: Date.now() };
      WidgetCore.sendAction('EMOTES_EVENT', {
        source: SOURCE, id: meta.id || ('e' + Date.now().toString(36)),
        user: this.lastBurst.user, count: spawned, mode: c.mode,
        names: names.slice(0, 6), origin: meta.origin || 'live', ts: Date.now()
      });
    }
    this.report();
    this.debug();
    return spawned;
  },

  createEmoteDOM(url, delayIndex, fragment, sizeF, speedF, blurF) {
    this.activeEmotesCount++;
    const wrap = document.createElement('div');
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    const staggerDelay = delayIndex * (0.05 + Math.random() * 0.03);
    let fallBackDestroyTime = 0;

    if (this.config.mode === 'bubble') {
      wrap.className = 'emote-bubble';
      const size = Math.random();
      const scale = (0.5 + size * 1.5) * sizeF;
      const duration = (5 + (1 - size) * 5) / speedF;
      let blur = 0;
      if (size > 0.85) blur = (size - 0.8) * 20 * blurF;
      else if (size < 0.2) blur = 2 * blurF;
      const xPos = 5 + Math.random() * 90;
      const swayDir = Math.random() > 0.5 ? 1 : -1;
      wrap.style.left = `${xPos}%`;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.setProperty('--e-dur', `${duration}s`);
      img.style.setProperty('--e-blur', `${blur}px`);
      img.style.setProperty('--e-scale', scale);
      img.style.setProperty('--e-dir', swayDir);
      wrap.appendChild(img);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
    } else {
      wrap.className = 'emote-fountain-x';
      img.className = 'emote-fountain-y';
      const dir = Math.random() > 0.5 ? 1 : -1;
      const distanceX = (100 + Math.random() * 600) * dir;
      const peakY = -300 - Math.random() * 600;
      const rot = (Math.random() * 720 - 360);
      const scale = (0.7 + Math.random() * 1.2) * sizeF;
      const startOffsetX = (Math.random() - 0.5) * 100;
      const duration = 3 / speedF;
      wrap.style.left = `calc(50% + ${startOffsetX}px)`;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.animationDuration = `${duration}s`;
      img.style.animationDelay = `${staggerDelay}s`;
      img.style.animationDuration = `${duration}s`;
      wrap.style.setProperty('--f-x', `${distanceX}px`);
      img.style.setProperty('--f-y', `${peakY}px`);
      img.style.setProperty('--f-rot', `${rot}deg`);
      img.style.setProperty('--f-scale', scale);
      wrap.appendChild(img);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
    }
    fragment.appendChild(wrap);

    let isDestroyed = false;
    const destroyEmote = () => {
      if (isDestroyed) return;
      isDestroyed = true;
      img.src = '';
      wrap.remove();
      this.activeEmotesCount = Math.max(0, this.activeEmotesCount - 1);
      this.report();
    };
    wrap.addEventListener('animationend', (e) => { if (e.target === wrap) destroyEmote(); });
    setTimeout(destroyEmote, fallBackDestroyTime);
  },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 300) {
      if (this._reportTimer) return;
      this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 320);
      return;
    }
    this._lastReport = now;
    const c = this.config;
    WidgetCore.sendAction('EMOTES_STATE', {
      source: SOURCE, enabled: c.enabled, mode: c.mode,
      active: this.activeEmotesCount, spawned: this.spawned, dropped: this.dropped,
      bursts: this.bursts, maxPerMsg: c.maxEmotes, maxGlobal: MAX_GLOBAL_EMOTES,
      size: c.size, speed: c.speed, glow: c.glow, blur: c.blur, sway: c.sway,
      lastBurst: this.lastBurst, master: WidgetCore.isMaster, ts: now
    });
    this.debug();
  },

  handleAction(action, payload = {}) {
    if (action === 'EMOTES_REQUEST_STATE') { this.report(true); return; }
    if (action === 'EMOTES_CLEAR') { this.clear(false); return; }
    if (action === 'TEST_EMOTES' || action === 'EMOTES_EMIT') {
      const target = String(payload.target || 'all').toLowerCase();
      if (target !== 'all' && target !== SOURCE) return;
      if (payload.emitId) {
        if (this.seen.has(payload.emitId)) return;
        this.seen.add(payload.emitId);
        if (this.seen.size > 300) this.seen.clear();
      }
      const list = Array.isArray(payload.emotes) && payload.emotes.length
        ? payload.emotes
        : [TEST_EMOTE('25', clampInt(payload.count, 1, 40, 6), 'Kappa')];
      this.spawn(list, { user: payload.user || 'Тест', origin: 'test', id: payload.emitId });
    }
  },

  handleChat(cmd, args) {
    if (cmd === '!emotesclear') { this.clear(false); return; }
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.emotes || {}) };
    let changed = false;
    if (cmd === '!emoteson' || cmd === '!emotes' || cmd === '!смайлы') {
      const arg = (args[0] || '').toLowerCase();
      const cur = conf.enabled === undefined ? true : isTrue(conf.enabled);
      conf.enabled = arg === 'on' ? true : (arg === 'off' ? false : !cur);
      changed = true;
    } else if (cmd === '!emotesmode') {
      const arg = (args[0] || '').toLowerCase();
      if (arg === 'bubble' || arg === 'fountain') { conf.mode = arg; changed = true; }
    } else if (cmd === '!emotesmax') {
      const v = clampInt(args[0], LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], NaN);
      if (!isNaN(v)) { conf.maxEmotes = v; changed = true; }
    }
    if (changed) {
      WidgetCore.updateWidgetConfig('emotes', conf);
      console.log(`[Emotes] ${cmd} применена`);
    }
  }
};

Dbg.init();
window.addEventListener('error', (e) => { console.error('[Emotes] Ошибка:', e.message); Dbg.set('ОШИБКА: ' + e.message); });

if (!AppEmotes.container) {
  console.error('[Emotes] В DOM нет #emotes-container — проверь widgets/emotes/index.html');
  Dbg.set('НЕТ КОНТЕЙНЕРА');
} else {
  WidgetCore.init({
    widgetId: 'emotes',
    source: SOURCE,
    onConfigUpdate: (config) => { if (config?.widgets?.emotes) AppEmotes.applyConfig(config.widgets.emotes); },
    onSocketOpen: () => AppEmotes.report(true),
    onTwitchMessage: (tags, message) => {
      const extracted = WidgetCore.getEmotesFromMessage(message, tags.emotes);
      AppEmotes.spawn(extracted, { user: tags['display-name'] || tags.username || 'Чат', origin: 'live' });
    },
    onWidgetAction: (action, payload) => AppEmotes.handleAction(action, payload),
    onTwitchCommand: (cmd, args) => AppEmotes.handleChat(cmd, args)
  });
  setInterval(() => AppEmotes.report(true), HEARTBEAT_MS);
  setTimeout(() => AppEmotes.report(true), 600);
  if (DEBUG) setTimeout(() => AppEmotes.spawn([TEST_EMOTE('25', 6, 'Kappa')], { user: 'Debug', origin: 'test' }), 900);
  console.log(`[Emotes] v2 запущен (${SOURCE}): телеметрия + тюнинг + target`);
}