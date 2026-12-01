/* ФАЙЛ: widgets/particles/script.js — v2 (телеметрия PARTICLES_STATE + FPS, target-адресация,
   всплеск / ударная волна / пересборка, тюнинг поля, duo-палитра, интерактив, master-guard, ?debug=1) */
import { WidgetCore } from '../shared/WidgetCore.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const MAX_PARTICLES = 160;
const BURST_LIFE_MS = 5200;
const SPRITE_STEPS = 8;
const LINK_BUCKETS = 16;
const POINTER_RADIUS = 150;

const DEFAULTS = {
  enabled: true, count: 30, distance: 80, speed: 0.2, size: 100,
  glow: 60, links: 40, twinkle: 50, interactive: true, duo: false,
  color: '#ff007f', color2: '#00e5ff'
};
const LIMITS = {
  count: [10, 100], distance: [25, 200], speed: [0.1, 2], size: [50, 200],
  glow: [0, 100], links: [0, 100], twinkle: [0, 100]
};

function isTrue(v) { return v === true || String(v) === 'true'; }
function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function clampNum(v, min, max, fb) { const n = parseFloat(v); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}
function rgbOf(hex) {
  const h = normalizeHex(hex, '#ff007f').slice(1);
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
function mixRgb(a, b, t) {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t)
  };
}
function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  return {
    enabled: c.enabled === undefined ? DEFAULTS.enabled : isTrue(c.enabled),
    count: clampInt(c.count, LIMITS.count[0], LIMITS.count[1], DEFAULTS.count),
    distance: clampInt(c.distance, LIMITS.distance[0], LIMITS.distance[1], DEFAULTS.distance),
    speed: clampNum(c.speed, LIMITS.speed[0], LIMITS.speed[1], DEFAULTS.speed),
    size: clampInt(c.size, LIMITS.size[0], LIMITS.size[1], DEFAULTS.size),
    glow: clampInt(c.glow, LIMITS.glow[0], LIMITS.glow[1], DEFAULTS.glow),
    links: clampInt(c.links, LIMITS.links[0], LIMITS.links[1], DEFAULTS.links),
    twinkle: clampInt(c.twinkle, LIMITS.twinkle[0], LIMITS.twinkle[1], DEFAULTS.twinkle),
    interactive: c.interactive === undefined ? DEFAULTS.interactive : isTrue(c.interactive),
    duo: c.duo === undefined ? DEFAULTS.duo : isTrue(c.duo),
    color: normalizeHex(c.color, DEFAULTS.color),
    color2: normalizeHex(c.color2, DEFAULTS.color2)
  };
}

const Dbg = {
  el: null,
  init() {
    if (!DEBUG) return;
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.92);border:1px solid #00e5ff;color:#00e5ff;font:700 12px/1.5 monospace;pointer-events:none;max-width:720px;';
    document.body.appendChild(this.el);
    this.set('загрузка…');
  },
  set(t) { if (this.el) this.el.textContent = `PARTICLES ${SOURCE} · ${t}`; }
};

const AppParticles = {
  canvas: document.getElementById('particles-canvas'),
  ctx: null,
  config: normalize({}),
  particles: [],
  sprites: [],
  spriteSize: 0,
  pointer: { x: -9999, y: -9999, active: false },
  fps: 0,
  linkCount: 0,
  seen: new Set(),
  _raf: null,
  _running: false,
  _lastFrame: 0,
  _resizeTimer: null,
  _lastReport: 0,
  _reportTimer: null,
  _seq: 0,

  init() {
    if (!this.canvas) { console.error('[Particles] В DOM нет #particles-canvas'); return; }
    this.ctx = this.canvas.getContext('2d', { alpha: true });
    this.resize();
    window.addEventListener('resize', () => {
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => this.resize(), 180);
    });
    window.addEventListener('mousemove', (e) => {
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.active = true;
    });
    window.addEventListener('mouseleave', () => { this.pointer.active = false; });
    window.addEventListener('mousedown', (e) => {
      if (this.config.interactive && this.config.enabled) this.shock(e.clientX, e.clientY, 5);
    });
    window.addEventListener('pagehide', () => this.stopLoop());
    this.applyConfig({});
    console.log(`[Particles] v2 запущен (${SOURCE}): телеметрия + тюнинг + интерактив`);
  },

  resize() {
    if (!this.canvas) return;
    const oldW = this.canvas.width || window.innerWidth;
    const oldH = this.canvas.height || window.innerHeight;
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = w; this.canvas.height = h;
    if (this.particles.length && oldW > 0 && oldH > 0) {
      const sx = w / oldW, sy = h / oldH;
      this.particles.forEach(p => { p.x *= sx; p.y *= sy; });
    }
  },

  buildSprites() {
    const c = this.config;
    const steps = c.duo ? SPRITE_STEPS : 1;
    const a = rgbOf(c.color), b = rgbOf(c.color2);
    const radius = 3;
    const glowBlur = 2 + (c.glow / 100) * 16;
    const size = Math.ceil((radius + glowBlur) * 2);
    this.spriteSize = size;
    this.sprites = [];
    for (let i = 0; i < steps; i++) {
      const t = steps === 1 ? 0 : i / (steps - 1);
      const rgb = c.duo ? mixRgb(a, b, t) : a;
      const cv = document.createElement('canvas');
      cv.width = size; cv.height = size;
      const g = cv.getContext('2d');
      g.beginPath();
      g.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
      g.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.85)`;
      g.shadowBlur = glowBlur;
      g.shadowColor = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 1)`;
      g.fill();
      this.sprites.push(cv);
    }
    this.particles.forEach(p => { p.sprite = p.sprite % this.sprites.length; });
  },

  makeParticle(burst, cx, cy) {
    const w = this.canvas.width, h = this.canvas.height;
    const angle = Math.random() * Math.PI * 2;
    const speed = burst ? 1.5 + Math.random() * 2.5 : 0;
    return {
      x: burst ? cx + (Math.random() - 0.5) * 60 : Math.random() * w,
      y: burst ? cy + (Math.random() - 0.5) * 60 : Math.random() * h,
      bx: (Math.random() - 0.5) * 1.6,
      by: (Math.random() - 0.5) * 1.6,
      ix: burst ? Math.cos(angle) * speed : 0,
      iy: burst ? Math.sin(angle) * speed : 0,
      r: 0.6 + Math.random() * 0.9,
      sprite: Math.floor(Math.random() * Math.max(1, this.sprites.length)),
      phase: Math.random() * Math.PI * 2,
      burst: !!burst,
      born: Date.now()
    };
  },

  syncCount() {
    const target = this.config.count;
    let permanent = this.particles.filter(p => !p.burst).length;
    while (permanent < target && this.particles.length < MAX_PARTICLES) {
      this.particles.push(this.makeParticle(false));
      permanent++;
    }
    if (permanent > target) {
      let toRemove = permanent - target;
      for (let i = this.particles.length - 1; i >= 0 && toRemove > 0; i--) {
        if (!this.particles[i].burst) { this.particles.splice(i, 1); toRemove--; }
      }
    }
  },

  applyConfig(raw) {
    const prev = this.config;
    this.config = normalize(raw);
    const c = this.config;
    const needSprites = !this.sprites.length
      || prev.color !== c.color || prev.color2 !== c.color2
      || prev.glow !== c.glow || prev.duo !== c.duo;
    if (needSprites) this.buildSprites();
    this.syncCount();
    if (c.enabled) this.startLoop();
    else { this.stopLoop(); if (this.ctx) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
    this.report();
    this.debug();
  },

  startLoop() {
    if (this._running) return;
    this._running = true;
    this._lastFrame = performance.now();
    const loop = (ts) => {
      if (!this._running) return;
      const dt = Math.min(64, ts - this._lastFrame);
      this._lastFrame = ts;
      this.step(dt, ts);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  },

  stopLoop() {
    this._running = false;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
  },

  burst(n, cx, cy) {
    const count = clampInt(n, 1, 40, 12);
    const w = this.canvas.width, h = this.canvas.height;
    const x = cx === undefined ? w / 2 : cx;
    const y = cy === undefined ? h / 2 : cy;
    let added = 0;
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      this.particles.push(this.makeParticle(true, x, y));
      added++;
    }
    if (!this._running && this.config.enabled) this.startLoop();
    return added;
  },

  shock(cx, cy, power) {
    const w = this.canvas.width, h = this.canvas.height;
    const x = cx === undefined ? w / 2 : cx;
    const y = cy === undefined ? h / 2 : cy;
    const p = power || 6;
    this.particles.forEach(pt => {
      const dx = pt.x - x, dy = pt.y - y;
      const dist = Math.max(24, Math.hypot(dx, dy));
      const force = p * Math.max(0.15, 1 - dist / 700);
      pt.ix += (dx / dist) * force;
      pt.iy += (dy / dist) * force;
    });
    if (!this._running && this.config.enabled) this.startLoop();
  },

  reseed() {
    const w = this.canvas.width, h = this.canvas.height;
    this.particles.forEach(pt => {
      if (!pt.burst) { pt.x = Math.random() * w; pt.y = Math.random() * h; pt.ix = 0; pt.iy = 0; }
    });
  },

  step(dt, ts) {
    const c = this.config;
    const ctx = this.ctx;
    const w = this.canvas.width, h = this.canvas.height;
    const now = Date.now();
    const speedF = c.speed;
    const sizeF = c.size / 100;
    const twinkleF = c.twinkle / 100;
    const frameScale = dt / 16.666;
    ctx.clearRect(0, 0, w, h);

    if (dt > 0) this.fps = this.fps * 0.9 + (1000 / dt) * 0.1;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.burst && now - p.born > BURST_LIFE_MS) { this.particles.splice(i, 1); continue; }
      if (c.interactive && this.pointer.active) {
        const dx = p.x - this.pointer.x, dy = p.y - this.pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < POINTER_RADIUS && dist > 0.01) {
          const force = (1 - dist / POINTER_RADIUS) * 0.5;
          p.ix += (dx / dist) * force * frameScale;
          p.iy += (dy / dist) * force * frameScale;
        }
      }
      p.x += (p.bx * speedF + p.ix) * frameScale;
      p.y += (p.by * speedF + p.iy) * frameScale;
      p.ix *= 0.94; p.iy *= 0.94;
      if (p.x < 0) { p.x = 0; p.bx = Math.abs(p.bx); }
      if (p.x > w) { p.x = w; p.bx = -Math.abs(p.bx); }
      if (p.y < 0) { p.y = 0; p.by = Math.abs(p.by); }
      if (p.y > h) { p.y = h; p.by = -Math.abs(p.by); }
    }

    const linkDist = c.distance;
    const linkDistSq = linkDist * linkDist;
    const maxAlpha = (c.links / 100) * 0.5;
    const buckets = [];
    for (let i = 0; i < LINK_BUCKETS; i++) buckets.push([]);
    let links = 0;
    if (maxAlpha > 0.005) {
      for (let a = 0; a < this.particles.length; a++) {
        const p1 = this.particles[a];
        for (let b = a + 1; b < this.particles.length; b++) {
          const p2 = this.particles[b];
          if (Math.abs(p1.x - p2.x) > linkDist || Math.abs(p1.y - p2.y) > linkDist) continue;
          const dx = p1.x - p2.x, dy = p1.y - p2.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < linkDistSq) {
            const opacity = (1 - Math.sqrt(dSq) / linkDist) * maxAlpha;
            let bi = Math.floor((opacity / Math.max(0.001, maxAlpha)) * LINK_BUCKETS);
            if (bi >= LINK_BUCKETS) bi = LINK_BUCKETS - 1;
            if (bi < 0) bi = 0;
            buckets[bi].push(p1.x, p1.y, p2.x, p2.y);
            links++;
          }
        }
      }
    }
    this.linkCount = links;
    const primary = rgbOf(c.color);
    ctx.lineWidth = 1;
    for (let i = 0; i < LINK_BUCKETS; i++) {
      const bucket = buckets[i];
      if (!bucket.length) continue;
      const alpha = ((i + 0.5) / LINK_BUCKETS) * maxAlpha;
      ctx.strokeStyle = `rgba(${primary.r}, ${primary.g}, ${primary.b}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      for (let j = 0; j < bucket.length; j += 4) {
        ctx.moveTo(bucket[j], bucket[j + 1]);
        ctx.lineTo(bucket[j + 2], bucket[j + 3]);
      }
      ctx.stroke();
    }

    const t = ts / 1000;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      let alpha = 0.9;
      if (twinkleF > 0) alpha = 0.9 - twinkleF * 0.5 * (0.5 + 0.5 * Math.sin(t * 2 + p.phase));
      if (p.burst) {
        const lifeLeft = 1 - (now - p.born) / BURST_LIFE_MS;
        alpha *= Math.max(0, Math.min(1, lifeLeft * 1.4));
      }
      const sprite = this.sprites[p.sprite % this.sprites.length];
      if (!sprite) continue;
      const drawSize = this.spriteSize * sizeF * p.r;
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.drawImage(sprite, p.x - drawSize / 2, p.y - drawSize / 2, drawSize, drawSize);
    }
    ctx.globalAlpha = 1;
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
    WidgetCore.sendAction('PARTICLES_STATE', {
      source: SOURCE,
      enabled: c.enabled,
      alive: this.particles.length,
      links: this.linkCount,
      fps: Math.round(this.fps),
      count: c.count, distance: c.distance, speed: c.speed, size: c.size,
      glow: c.glow, linksOpacity: c.links, twinkle: c.twinkle,
      interactive: c.interactive, duo: c.duo, color: c.color, color2: c.color2,
      master: WidgetCore.isMaster,
      ts: now
    });
    this.debug();
  },

  debug() {
    if (!DEBUG) return;
    const c = this.config;
    Dbg.set(`enabled=${c.enabled} alive=${this.particles.length} links=${this.linkCount} fps=${Math.round(this.fps)} duo=${c.duo} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'}`);
  },

  emitEvent(kind, extra) {
    this._seq++;
    WidgetCore.sendAction('PARTICLES_EVENT', {
      source: SOURCE,
      id: 'p' + Date.now().toString(36) + '-' + this._seq,
      kind,
      ts: Date.now(),
      ...(extra || {})
    });
  },

  handleAction(action, payload = {}) {
    if (action === 'PARTICLES_REQUEST_STATE') { this.report(true); return; }
    const target = String(payload.target || 'all').toLowerCase();
    const scoped = (target === 'all' || target === SOURCE);
    if (action === 'PARTICLES_BURST') {
      if (!scoped) return;
      if (payload.emitId) {
        if (this.seen.has(payload.emitId)) return;
        this.seen.add(payload.emitId);
        if (this.seen.size > 300) this.seen.clear();
      }
      if (!this.config.enabled) return;
      const added = this.burst(payload.count);
      this.emitEvent('burst', { count: added });
      this.report();
      return;
    }
    if (action === 'PARTICLES_SHOCK') {
      if (!scoped) return;
      if (payload.emitId) {
        if (this.seen.has(payload.emitId)) return;
        this.seen.add(payload.emitId);
      }
      if (!this.config.enabled) return;
      this.shock(undefined, undefined, 7);
      this.emitEvent('shock', {});
      this.report();
      return;
    }
    if (action === 'PARTICLES_RESEED') {
      if (!scoped) return;
      if (payload.emitId) {
        if (this.seen.has(payload.emitId)) return;
        this.seen.add(payload.emitId);
      }
      this.reseed();
      this.emitEvent('reseed', {});
      this.report();
      return;
    }
  },

  handleChat(cmd, args) {
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.particles || {}) };
    let changed = false;
    if (cmd === '!particleson' || cmd === '!particles' || cmd === '!частицы') {
      const arg = (args[0] || '').toLowerCase();
      if (arg === 'on' || arg === 'off' || args.length === 0) {
        const cur = conf.enabled === undefined ? true : isTrue(conf.enabled);
        conf.enabled = arg === 'on' ? true : (arg === 'off' ? false : !cur);
        changed = true;
      } else if (args.length >= 4) {
        const count = parseInt(args[0], 10);
        const dist = parseInt(args[1], 10);
        const speed = parseFloat(args[2]);
        let color = args[3];
        if (!color.startsWith('#')) color = '#' + color;
        if (!isNaN(count) && !isNaN(dist) && !isNaN(speed)) {
          conf.count = count; conf.distance = dist; conf.speed = speed;
          conf.color = color; conf.enabled = true;
          changed = true;
        }
      }
    } else if (cmd === '!pcount') {
      const v = clampInt(args[0], LIMITS.count[0], LIMITS.count[1], NaN);
      if (!isNaN(v)) { conf.count = v; changed = true; }
    } else if (cmd === '!pdist') {
      const v = clampInt(args[0], LIMITS.distance[0], LIMITS.distance[1], NaN);
      if (!isNaN(v)) { conf.distance = v; changed = true; }
    } else if (cmd === '!pspeed') {
      const v = clampNum(args[0], LIMITS.speed[0], LIMITS.speed[1], NaN);
      if (!isNaN(v)) { conf.speed = v; changed = true; }
    } else if (cmd === '!pcolor') {
      const hex = normalizeHex(args[0], null);
      if (hex) { conf.color = hex; changed = true; }
    }
    if (changed) {
      WidgetCore.updateWidgetConfig('particles', conf);
      console.log(`[Particles] ${cmd} применена`);
    }
  }
};

Dbg.init();
window.addEventListener('error', (e) => {
  console.error('[Particles] Ошибка:', e.message);
  Dbg.set('ОШИБКА: ' + e.message);
});

if (!AppParticles.canvas) {
  console.error('[Particles] В DOM нет #particles-canvas — проверь widgets/particles/index.html');
  Dbg.set('НЕТ КАНВАСА');
} else {
  AppParticles.init();
  WidgetCore.init({
    widgetId: 'particles',
    source: SOURCE,
    onConfigUpdate: (config) => { if (config?.widgets?.particles) AppParticles.applyConfig(config.widgets.particles); },
    onSocketOpen: () => AppParticles.report(true),
    onWidgetAction: (action, payload) => AppParticles.handleAction(action, payload),
    onTwitchCommand: (cmd, args) => AppParticles.handleChat(cmd, args)
  });
  setInterval(() => AppParticles.report(true), HEARTBEAT_MS);
  setTimeout(() => AppParticles.report(true), 600);
  if (DEBUG) setTimeout(() => { AppParticles.burst(12); AppParticles.emitEvent('burst', { count: 12 }); }, 1200);
}