// ФАЙЛ: widgets/emotes/script.js
/* ФАЙЛ: widgets/emotes/script.js — v4 (режимы: bubble/fountain/vortex/snake/blackhole/auto)
*
* НОВОЕ В v4:
*   • ФОНТАН прокачан: параллакс-глубина (дальние смайлы мельче/размытее/позади),
*     вспышка у жерла на каждый залп и ПРИЗЕМЛЕНИЕ с тремя судьбами
*     (bounce — отскок, splat — шлепок с каплями вниз, roll — прокат).
*     Приземление запечено в keyframes судьбы (без freeze-таймингов);
*     капли шлепка выпускаются одним таймером в момент контакта.
*   • ВИХРЬ: вложенные обёртки подъём→орбита→радиус (сходится и выбрасывает).
*   • ЗМЕЙКА: offset-path, общий путь на залп + stagger → «паровозик».
*     Fallback на translateX, если offset-path не поддержан рантаймом.
*   • ЧЁРНАЯ ДЫРА: стягивание с краёв к центру с ускорением, схлопывание
*     и сингулярность (тёмный диск + кольцо) на залп.
*   • АВТО-МИКС: mode='auto' → случайный конкретный режим на каждый залп.
*
* СОХРАНЕНО ИЗ v3: пузыри с хлопками, общий генератор вспышек/капель,
*   трекинг таймеров, дедуп emitId, лимиты, телеметрия, debug-автотест.
*/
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

/** Конкретные режимы; 'auto' — мета-режим, резолвится на каждый залп. */
const MODE_IDS = ['bubble', 'fountain', 'vortex', 'snake', 'blackhole'];
const ALL_MODES = [...MODE_IDS, 'auto'];

const SNAKE_OK = (() => {
  try { return typeof CSS !== 'undefined' && CSS.supports && CSS.supports('offset-path', 'path("M0 0 L1 1")'); }
  catch (e) { return false; }
})();

const BUBBLE = {
  popChance: 0.55, popChanceMin: 0.25, popChanceMax: 0.85, popSizeBias: 0.25,
  popWindow: [0.28, 0.85], popDurationMs: 700,
  droplets: [5, 8], dropDistance: [22, 54], dropSize: [3, 6], dropStaggerMs: 90,
  dropColors: ['#ffffff', '#9fe8ff', '#ffc9e4', '#fff3d6']
};
const FOUNTAIN = {
  fates: ['bounce', 'splat', 'roll'],
  landAt: 0.78,                 // доля пути, где происходит контакт (таймер капель)
  depthBlur: 3,                 // px размытия на дальнем плане * blurF
  droplets: [4, 7], dropDistance: [16, 40], dropSize: [2.5, 5], dropStaggerMs: 60,
  dropColors: ['#ffffff', '#ffd9a0', '#ffb37a', '#fff3d6'],
  muzzleColors: ['#ffffff', '#ffe9b0', '#ffc857', '#ff9a4d'],
  muzzleMs: 620
};
const VORTEX = { turns: [1.5, 2.5], radius: [60, 160], dur: [4, 6], depthBlur: 2.5 };
const SNAKE = { paths: ['sine', 'zigzag', 'loop'], stagger: 0.12, dur: [5, 7], depthBlur: 2 };
const BLACKHOLE = { dur: [3.5, 5], spin: [360, 720], depthBlur: 2.5, coreColors: ['#ffffff', '#9fe8ff', '#c9a2ff', '#ff9ad5'] };

function isTrue(v) { return v === true || String(v) === 'true'; }
function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  const n = (k) => clampInt(c[k], LIMITS[k][0], LIMITS[k][1], DEFAULTS[k]);
  return {
    enabled: c.enabled === undefined ? DEFAULTS.enabled : isTrue(c.enabled),
    mode: ALL_MODES.includes(c.mode) ? c.mode : 'bubble',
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
  spawned: 0, dropped: 0, popped: 0, bursts: 0,
  lastBurst: null,
  seen: new Set(),
  _lastReport: 0, _reportTimer: null,

  applyConfig(raw) {
    this.config = normalize(raw);
    const c = this.config;
    const root = document.documentElement;
    root.style.setProperty('--em-glow', (c.glow / 100).toFixed(2));
    root.style.setProperty('--em-sway', (c.sway / 100).toFixed(2));
    if (!c.enabled) this.clear(true);
    this.report(); this.debug();
  },
  debug() {
    if (!DEBUG) return;
    const c = this.config;
    Dbg.set(`enabled=${c.enabled} mode=${c.mode} active=${this.activeEmotesCount} spawned=${this.spawned} popped=${this.popped} master=${WidgetCore.isMaster} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'}`);
  },
  clear(silent) {
    if (this.container) this.container.innerHTML = '';
    this.activeEmotesCount = 0;
    if (!silent) console.log(`[Emotes:${SOURCE}] Экран очищен`);
    this.report(); this.debug();
  },

  /* ------------------------------------------------ общий генератор вспышек/капель */
  spawnBurst(parent, o) {
    const burst = document.createElement('span');
    burst.className = 'emote-pop';
    burst.setAttribute('aria-hidden', 'true');
    const flash = document.createElement('i'); flash.className = 'emote-pop-flash';
    const ring = document.createElement('i'); ring.className = 'emote-pop-ring';
    burst.appendChild(flash); burst.appendChild(ring);
    const count = Math.round(rand(o.count[0], o.count[1]));
    for (let i = 0; i < count; i++) {
      const drop = document.createElement('i');
      drop.className = 'emote-pop-drop';
      const angle = Math.random() * Math.PI * 2;
      const dist = rand(o.dist[0], o.dist[1]);
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist * 0.8 - 6;
      const ds = rand(o.size[0], o.size[1]);
      drop.style.setProperty('--dx', `${dx.toFixed(1)}px`);
      drop.style.setProperty('--dy', `${dy.toFixed(1)}px`);
      drop.style.setProperty('--ds', `${ds.toFixed(1)}px`);
      drop.style.setProperty('--dc', o.colors[i % o.colors.length]);
      drop.style.setProperty('--dd', `${Math.round(Math.random() * o.stagger)}ms`);
      drop.style.setProperty('--g', `${o.gravity}px`);
      burst.appendChild(drop);
    }
    parent.appendChild(burst);
    return burst;
  },
  /** Хост-точка для вспышки на уровне контейнера (жерло / сингулярность). */
  burstHost(cls, ttlMs) {
    const host = document.createElement('span');
    host.className = cls;
    host.setAttribute('aria-hidden', 'true');
    this.container.appendChild(host);
    setTimeout(() => host.remove(), ttlMs);
    return host;
  },
  muzzleFlash() {
    const host = this.burstHost('emote-nozzle', FOUNTAIN.muzzleMs);
    this.spawnBurst(host, { colors: FOUNTAIN.muzzleColors, count: [5, 7], dist: [14, 34], size: [2, 4], gravity: -16, stagger: 50 });
  },
  singularity(burst, durMs) {
    const host = this.burstHost('emote-core', durMs + 700);
    const disc = document.createElement('i'); disc.className = 'emote-core-disc';
    disc.style.setProperty('--core-dur', `${durMs}ms`);
    host.appendChild(disc);
    this.spawnBurst(host, { colors: BLACKHOLE.coreColors, count: [7, 10], dist: [26, 60], size: [2.5, 5], gravity: 0, stagger: 120 });
  },

  /* ------------------------------------------------------------- спавн залпа */
  spawn(emotesList, meta = {}) {
    if (!this.config.enabled || !Array.isArray(emotesList) || emotesList.length === 0 || !this.container) return 0;
    if (this.activeEmotesCount >= MAX_GLOBAL_EMOTES) { this.dropped++; this.report(); return 0; }
    const c = this.config;
    const mode = c.mode === 'auto' ? pick(MODE_IDS) : c.mode;
    const sizeF = c.size / 100, speedF = c.speed / 100, blurF = c.blur / 100;
    const burst = {
      mode,
      w: this.container.clientWidth || 1920,
      h: this.container.clientHeight || 1080,
      path: mode === 'snake' ? this.snakePath() : null
    };
    let spawned = 0, delayIndex = 0;
    const names = [];
    const fragment = document.createDocumentFragment();
    for (const emote of emotesList) {
      const count = Math.max(1, parseInt(emote.count, 10) || 1);
      if (emote.name) names.push(emote.name);
      for (let i = 0; i < count; i++) {
        if (spawned >= c.maxEmotes || this.activeEmotesCount >= MAX_GLOBAL_EMOTES) { this.dropped++; break; }
        this.createEmoteDOM(emote.url, delayIndex, fragment, sizeF, speedF, blurF, burst);
        spawned++; delayIndex++;
      }
      if (spawned >= c.maxEmotes || this.activeEmotesCount >= MAX_GLOBAL_EMOTES) break;
    }
    this.container.appendChild(fragment);
    if (spawned > 0) {
      if (mode === 'fountain') this.muzzleFlash();
      if (mode === 'blackhole') this.singularity(burst, (BLACKHOLE.dur[1] / speedF) * 1000);
      this.spawned += spawned; this.bursts++;
      this.lastBurst = { user: meta.user || 'Чат', count: spawned, mode, ts: Date.now() };
      WidgetCore.sendAction('EMOTES_EVENT', {
        source: SOURCE, id: meta.id || ('e' + Date.now().toString(36)),
        user: this.lastBurst.user, count: spawned, mode,
        names: names.slice(0, 6), origin: meta.origin || 'live', ts: Date.now()
      });
    }
    this.report(); this.debug();
    return spawned;
  },

  snakePath() {
    const w = this.container.clientWidth || 1920, h = this.container.clientHeight || 1080;
    const kind = pick(SNAKE.paths);
    const y = h / 2, amp = h * 0.26;
    if (kind === 'zigzag') {
      return `M -80 ${h * 0.7} L ${w * 0.25} ${h * 0.3} L ${w * 0.5} ${h * 0.7} L ${w * 0.75} ${h * 0.3} L ${w + 80} ${h * 0.7}`;
    }
    if (kind === 'loop') {
      return `M -80 ${y} C ${w * 0.3} ${y} ${w * 0.3} ${h * 0.1} ${w * 0.5} ${h * 0.1} C ${w * 0.7} ${h * 0.1} ${w * 0.7} ${h * 0.9} ${w * 0.5} ${h * 0.9} C ${w * 0.35} ${h * 0.9} ${w * 0.4} ${y} ${w + 80} ${y}`;
    }
    return `M -80 ${y} Q ${w * 0.25} ${y - amp} ${w * 0.5} ${y} Q ${w * 0.75} ${y + amp} ${w + 80} ${y}`;
  },

  /* ------------------------------------------------------- DOM одного смайла */
  createEmoteDOM(url, delayIndex, fragment, sizeF, speedF, blurF, burst) {
    this.activeEmotesCount++;
    const mode = burst.mode;
    const wrap = document.createElement('div');
    const img = document.createElement('img');
    img.src = url; img.alt = '';
    const staggerDelay = delayIndex * (mode === 'snake' ? SNAKE.stagger : (0.05 + Math.random() * 0.03));
    const depth = Math.random();
    let fallBackDestroyTime = 0;
    let isDestroyed = false;
    let fallTimer = null, popTimer = null, fateTimer = null;
    const destroyEmote = () => {
      if (isDestroyed) return;
      isDestroyed = true;
      if (fallTimer) { clearTimeout(fallTimer); fallTimer = null; }
      if (popTimer) { clearTimeout(popTimer); popTimer = null; }
      if (fateTimer) { clearTimeout(fateTimer); fateTimer = null; }
      img.src = '';
      wrap.remove();
      this.activeEmotesCount = Math.max(0, this.activeEmotesCount - 1);
      this.report();
    };
    const depthScale = 0.6 + depth * 0.8;
    const depthBlur = (1 - depth) * blurF;
    const depthZ = 1 + Math.round(depth * 8);
    const depthOp = 0.55 + depth * 0.45;

    if (mode === 'bubble') {
      wrap.className = 'emote-bubble';
      const body = document.createElement('span'); body.className = 'emote-bubble-body';
      const size = Math.random();
      const scale = (0.5 + size * 1.5) * sizeF;
      const duration = (5 + (1 - size) * 5) / speedF;
      let blur = 0;
      if (size > 0.85) blur = (size - 0.8) * 20 * blurF;
      else if (size < 0.2) blur = 2 * blurF;
      wrap.style.left = `${5 + Math.random() * 90}%`;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.setProperty('--e-dur', `${duration}s`);
      wrap.style.setProperty('--e-scale', scale);
      wrap.style.setProperty('--e-dir', Math.random() > 0.5 ? 1 : -1);
      img.style.setProperty('--e-blur', `${blur}px`);
      body.appendChild(img); wrap.appendChild(body);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
      const popChance = Math.max(BUBBLE.popChanceMin, Math.min(BUBBLE.popChanceMax, BUBBLE.popChance + (0.5 - size) * BUBBLE.popSizeBias));
      if (Math.random() < popChance) {
        const progress = rand(BUBBLE.popWindow[0], BUBBLE.popWindow[1]);
        popTimer = setTimeout(() => {
          popTimer = null;
          if (isDestroyed) return;
          if (!wrap.isConnected) { destroyEmote(); return; }
          if (fallTimer) { clearTimeout(fallTimer); fallTimer = null; }
          this.popBubble(wrap, body);
          fallTimer = setTimeout(destroyEmote, BUBBLE.popDurationMs);
        }, (staggerDelay + duration * progress) * 1000);
      }
      wrap.addEventListener('animationend', (e) => { if (e.target === wrap) destroyEmote(); });

    } else if (mode === 'fountain') {
      const fate = pick(FOUNTAIN.fates);
      wrap.className = 'emote-fountain-x';
      img.className = `emote-fountain-y is-${fate}`;
      const dir = Math.random() > 0.5 ? 1 : -1;
      const distanceX = (100 + Math.random() * 600) * dir;
      const peakY = -300 - Math.random() * 600;
      const rot = (Math.random() * 720 - 360);
      const scale = (0.7 + Math.random() * 1.2) * sizeF * depthScale;
      const duration = 3 / speedF;
      wrap.style.left = `calc(50% + ${(Math.random() - 0.5) * 100}px)`;
      wrap.style.zIndex = depthZ;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.animationDuration = `${duration}s`;
      wrap.style.setProperty('--f-x', `${distanceX}px`);
      wrap.style.setProperty('--f-op', depthOp.toFixed(2));
      img.style.animationDelay = `${staggerDelay}s`;
      img.style.animationDuration = `${duration}s`;
      img.style.setProperty('--f-y', `${peakY}px`);
      img.style.setProperty('--f-rot', `${rot}deg`);
      img.style.setProperty('--f-scale', scale.toFixed(2));
      img.style.setProperty('--f-blur', `${(depthBlur * FOUNTAIN.depthBlur).toFixed(1)}px`);
      img.style.setProperty('--f-floor', '40px');
      wrap.appendChild(img);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
      if (fate === 'splat') {
        fateTimer = setTimeout(() => {
          fateTimer = null;
          if (isDestroyed || !wrap.isConnected) return;
          this.spawnBurst(img.parentNode === wrap ? wrap : wrap, { colors: FOUNTAIN.dropColors, count: FOUNTAIN.droplets, dist: FOUNTAIN.dropDistance, size: FOUNTAIN.dropSize, gravity: 34, stagger: FOUNTAIN.dropStaggerMs });
        }, (staggerDelay + duration * FOUNTAIN.landAt) * 1000);
      }
      wrap.addEventListener('animationend', (e) => { if (e.target === wrap) destroyEmote(); });

    } else if (mode === 'vortex') {
      wrap.className = 'emote-vortex';
      const orbit = document.createElement('span'); orbit.className = 'vortex-orbit';
      const arm = document.createElement('span'); arm.className = 'vortex-arm';
      const dir = Math.random() > 0.5 ? 1 : -1;
      const duration = rand(VORTEX.dur[0], VORTEX.dur[1]) / speedF;
      const scale = (0.6 + Math.random() * 1.1) * sizeF * depthScale;
      wrap.style.zIndex = depthZ;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.animationDuration = `${duration}s`;
      wrap.style.setProperty('--v-op', depthOp.toFixed(2));
      orbit.style.animationDelay = `${staggerDelay}s`;
      orbit.style.animationDuration = `${duration}s`;
      orbit.style.setProperty('--v-turns', rand(VORTEX.turns[0], VORTEX.turns[1]).toFixed(2));
      orbit.style.setProperty('--v-dir', dir);
      arm.style.animationDelay = `${staggerDelay}s`;
      arm.style.animationDuration = `${duration}s`;
      arm.style.setProperty('--v-r0', `${rand(VORTEX.radius[0], VORTEX.radius[1]).toFixed(0)}px`);
      img.style.animationDelay = `${staggerDelay}s`;
      img.style.animationDuration = `${duration}s`;
      img.style.setProperty('--v-scale', scale.toFixed(2));
      img.style.setProperty('--v-blur', `${(depthBlur * VORTEX.depthBlur).toFixed(1)}px`);
      img.style.setProperty('--v-dir', dir);
      arm.appendChild(img); orbit.appendChild(arm); wrap.appendChild(orbit);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
      wrap.addEventListener('animationend', (e) => { if (e.target === wrap) destroyEmote(); });

    } else if (mode === 'snake') {
      const duration = rand(SNAKE.dur[0], SNAKE.dur[1]) / speedF;
      const scale = (0.7 + Math.random() * 0.9) * sizeF * depthScale;
      img.style.setProperty('--s-scale', scale.toFixed(2));
      img.style.setProperty('--s-blur', `${(depthBlur * SNAKE.depthBlur).toFixed(1)}px`);
      wrap.style.zIndex = depthZ;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.animationDuration = `${duration}s`;
      wrap.style.setProperty('--s-op', depthOp.toFixed(2));
      if (SNAKE_OK && burst.path) {
        wrap.className = 'emote-snake';
        wrap.style.offsetPath = `path('${burst.path}')`;
        wrap.style.offsetRotate = 'auto';
      } else {
        wrap.className = 'emote-snake-fb';
        wrap.style.setProperty('--s-y', `${(burst.h * 0.5).toFixed(0)}px`);
      }
      wrap.appendChild(img);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
      wrap.addEventListener('animationend', (e) => { if (e.target === wrap) destroyEmote(); });

    } else { /* blackhole */
      wrap.className = 'emote-blackhole';
      const w = burst.w, h = burst.h;
      const angle = Math.random() * Math.PI * 2;
      const sx = w / 2 + Math.cos(angle) * w * 0.62;
      const sy = h / 2 + Math.sin(angle) * h * 0.62;
      const duration = rand(BLACKHOLE.dur[0], BLACKHOLE.dur[1]) / speedF;
      const scale = (0.7 + Math.random() * 1.1) * sizeF * depthScale;
      wrap.style.left = `${sx.toFixed(0)}px`;
      wrap.style.top = `${sy.toFixed(0)}px`;
      wrap.style.zIndex = depthZ;
      wrap.style.animationDelay = `${staggerDelay}s`;
      wrap.style.animationDuration = `${duration}s`;
      wrap.style.setProperty('--bh-dx', `${(w / 2 - sx).toFixed(0)}px`);
      wrap.style.setProperty('--bh-dy', `${(h / 2 - sy).toFixed(0)}px`);
      wrap.style.setProperty('--bh-scale', scale.toFixed(2));
      wrap.style.setProperty('--bh-rot', `${pick(BLACKHOLE.spin) * (Math.random() > 0.5 ? 1 : -1)}deg`);
      wrap.style.setProperty('--bh-op', depthOp.toFixed(2));
      img.style.setProperty('--bh-blur', `${(depthBlur * BLACKHOLE.depthBlur).toFixed(1)}px`);
      wrap.appendChild(img);
      fallBackDestroyTime = (duration + staggerDelay + 1) * 1000;
      wrap.addEventListener('animationend', (e) => { if (e.target === wrap) destroyEmote(); });
    }

    fragment.appendChild(wrap);
    fallTimer = setTimeout(destroyEmote, fallBackDestroyTime);
  },

  popBubble(wrap, body) {
    try {
      const wm = getComputedStyle(wrap).transform;
      wrap.style.transform = wm && wm !== 'none' ? wm : 'translateY(0)';
      wrap.style.opacity = getComputedStyle(wrap).opacity || '1';
      wrap.style.animation = 'none';
      const bm = getComputedStyle(body).transform;
      body.style.transform = bm && bm !== 'none' ? bm : 'none';
      body.style.animation = 'none';
      this.spawnBurst(body, { colors: BUBBLE.dropColors, count: BUBBLE.droplets, dist: BUBBLE.dropDistance, size: BUBBLE.dropSize, gravity: 22, stagger: BUBBLE.dropStaggerMs });
      wrap.classList.add('is-popping');
      this.popped++;
      this.debug();
    } catch (e) {
      console.warn('[Emotes] Хлопок пузыря не удался:', e && e.message);
    }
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
      active: this.activeEmotesCount, spawned: this.spawned, dropped: this.dropped, popped: this.popped,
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
      if (ALL_MODES.includes(arg)) { conf.mode = arg; changed = true; }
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
  console.log(`[Emotes] v4 запущен (${SOURCE}): режимы ${ALL_MODES.join('/')}, snake-offset=${SNAKE_OK}`);
}