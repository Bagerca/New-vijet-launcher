/* ФАЙЛ: widgets/shoutout/script.js — v4 (debug-автотест в OBS + трассировка полученных действий; офлайн-фолбэк сохранён) */
import { WidgetCore } from '../shared/WidgetCore.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const OUT_MS = 800;
const QUEUE_MAX = 12;
const FETCH_TIMEOUT = 5000;
const FETCH_ATTEMPTS = 2;
const SOUND_PATH = '../../data/sounds/shoutout.mp3';
const DEFAULTS = { duration: 8, soundEnabled: true, volume: 50 };
const LIMITS = { duration: [2, 30], volume: [0, 100] };

function isTrue(v) { return v === true || String(v) === 'true'; }
function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

function cleanLogin(raw) {
  const s = String(raw ?? '').trim().replace(/^@+/, '').split(/[\s,/]+/)[0].toLowerCase();
  return /^[a-z0-9_]{2,28}$/.test(s) ? s : null;
}

function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  return {
    duration: clampInt(c.duration, LIMITS.duration[0], LIMITS.duration[1], DEFAULTS.duration),
    soundEnabled: c.soundEnabled === undefined ? DEFAULTS.soundEnabled : isTrue(c.soundEnabled),
    volume: clampInt(c.volume, LIMITS.volume[0], LIMITS.volume[1], DEFAULTS.volume)
  };
}

function initialsOf(name) {
  const words = String(name || '?').split(/[\s_]+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return String(name || '?').substring(0, 2).toUpperCase();
}

function colorFromLogin(login) {
  let hash = 0;
  const s = String(login || '');
  for (let i = 0; i < s.length; i++) hash = s.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash % 360);
  const toHex = (h) => {
    const sat = 0.85, l = 0.55;
    const a = sat * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
      return Math.round(255 * c).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  };
  return toHex(hue);
}

function localAvatar(name, color) {
  const initials = esc(initialsOf(name));
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${color}'/><stop offset='1' stop-color='#1a1a1e'/></linearGradient></defs><rect width='140' height='140' fill='url(#g)'/><text x='70' y='90' font-family='Montserrat,Arial,sans-serif' font-size='54' font-weight='900' fill='#ffffff' text-anchor='middle'>${initials}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

async function fetchJson(url, timeoutMs) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, timeoutMs) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function loadUser(login) {
  const url = `https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`;
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt++) {
    try {
      const data = await fetchJson(url, FETCH_TIMEOUT);
      if (Array.isArray(data) && data[0]) return data[0];
      return null;
    } catch (err) {
      console.warn(`[Shoutout:${SOURCE}] API попытка ${attempt}/${FETCH_ATTEMPTS} не удалась:`, err && err.message);
      if (attempt < FETCH_ATTEMPTS) await new Promise(r => setTimeout(r, 400));
    }
  }
  return null;
}

const Dbg = {
  el: null,
  init() {
    if (!DEBUG) return;
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.9);border:1px solid #ff007f;color:#ff007f;font:700 12px/1.5 monospace;pointer-events:none;max-width:640px;';
    document.body.appendChild(this.el);
    this.set('загрузка…');
  },
  set(text) { if (this.el) this.el.textContent = `SHOUTOUT ${SOURCE} · ${text}`; }
};

const AppShoutout = {
  container: document.getElementById('shoutout-container'),
  queue: [],
  current: null,
  isPlaying: false,
  shown: 0,
  dropped: 0,
  lastError: null,
  lastAction: null,
  lastTarget: null,
  lastAdd: null,
  config: normalize({}),
  seen: new Set(),
  _outTimer: null,
  _endTimer: null,
  _playToken: 0,
  _lastReport: 0,
  _reportTimer: null,
  _lastSoundAt: 0,

  applyConfig(raw) {
    this.config = normalize(raw);
    this.report();
    this.debug();
  },

  debug() {
    if (!DEBUG) return;
    const last = this.lastAction
      ? `${this.lastAction}${this.lastTarget ? ':' + this.lastTarget : ''}${this.lastAdd === false ? '(отфильтровано)' : ''}`
      : '—';
    Dbg.set(`queue=${this.queue.length} playing=${this.isPlaying} shown=${this.shown} master=${WidgetCore.isMaster} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'} err=${this.lastError || 'нет'} last=${last}`);
  },

  _clearTimers() {
    if (this._outTimer) { clearTimeout(this._outTimer); this._outTimer = null; }
    if (this._endTimer) { clearTimeout(this._endTimer); this._endTimer = null; }
  },

  add(username, origin = 'test', emitId = null) {
    if (emitId) {
      if (this.seen.has(emitId)) { this.lastAdd = false; this.debug(); return false; }
      this.seen.add(emitId);
      if (this.seen.size > 300) this.seen.clear();
    }
    const user = cleanLogin(username);
    if (!user) {
      this.dropped++; this.lastAdd = false;
      console.warn('[Shoutout] Некорректный ник:', username);
      this.report(); this.debug();
      return false;
    }
    if ((this.current && this.current.user === user) || this.queue.some(q => q.user === user)) {
      this.dropped++; this.lastAdd = false;
      this.report(); this.debug();
      return false;
    }
    if (this.queue.length >= QUEUE_MAX) {
      this.dropped++; this.lastAdd = false;
      console.warn('[Shoutout] Очередь переполнена — событие отброшено:', user);
      this.report(); this.debug();
      return false;
    }
    this.queue.push({
      id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      user,
      origin
    });
    this.lastAdd = true;
    console.log(`[Shoutout:${SOURCE}] Принят ${user} (${origin}), очередь ${this.queue.length}`);
    if (!this.isPlaying) this.playNext();
    this.report(); this.debug();
    return true;
  },

  async playNext() {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      this.current = null;
      this.report(); this.debug();
      return;
    }
    this.isPlaying = true;
    const item = this.queue.shift();
    const token = ++this._playToken;
    this.report();
    const data = await loadUser(item.user);
    if (token !== this._playToken) return;
    if (data) {
      this.lastError = null;
      this.render(data, item);
    } else {
      this.lastError = `API недоступен для ${item.user} — карточка без данных`;
      console.warn(`[Shoutout:${SOURCE}] ${this.lastError}`);
      this.render({
        login: item.user,
        displayName: item.user,
        chatColor: colorFromLogin(item.user),
        logo: null,
        followers: null,
        lastBroadcast: null
      }, item);
    }
  },

  render(userData, item) {
    if (!this.container) return;
    this._clearTimers();
    const displayName = String(userData.displayName || userData.login || item.user);
    const color = normalizeHex(userData.chatColor, colorFromLogin(item.user));
    const fallbackAvatar = localAvatar(displayName, color);
    const avatar = userData.logo ? String(userData.logo) : fallbackAvatar;
    const hasFollowers = userData.followers !== null && userData.followers !== undefined;
    const followers = hasFollowers ? Math.max(0, Number(userData.followers) || 0) : null;
    const followersText = followers === null ? '—' : followers.toLocaleString('ru-RU');
    const category = String((userData.lastBroadcast && userData.lastBroadcast.game && userData.lastBroadcast.game.displayName) || 'Just Chatting');
    this.current = { id: item.id, user: item.user, displayName, followers: followers || 0, category, color, avatar, origin: item.origin };
    this.container.style.setProperty('--user-color', color);
    this.container.style.setProperty('--user-glow', `${color}44`);
    this.container.innerHTML = `
<div class="so-card">
<div class="so-shine"></div>
<div class="so-left">
<div class="so-avatar-wrapper">
<img src="${esc(avatar)}" class="so-avatar" alt="">
<div class="so-avatar-ring"></div>
</div>
</div>
<div class="so-right">
<div class="so-badge">
<div class="so-dot"></div>
ВНИМАНИЕ, РЕКОМЕНДАЦИЯ
</div>
<div class="so-name" style="background-image: linear-gradient(90deg, ${color} 0%, #1a1a1a 120%);">
${esc(displayName)}
</div>
<div class="so-meta">
<div class="so-meta-item">🎮 ${esc(category)}</div>
<div class="so-meta-item">👥 ${followersText} фолл.</div>
</div>
<div class="so-url">
twitch.tv/<span>${esc(item.user)}</span>
</div>
</div>
</div>`;
    const img = this.container.querySelector('.so-avatar');
    if (img) img.onerror = () => { img.onerror = null; img.src = fallbackAvatar; };
    this.container.classList.remove('hidden', 'shoutout-out', 'shoutout-in');
    void this.container.offsetWidth;
    this.container.classList.add('shoutout-in');
    this.playSound(item.origin);
    this.shown++;
    WidgetCore.sendAction('SHOUTOUT_EVENT', {
      source: SOURCE, id: item.id, user: item.user, displayName,
      followers: followers || 0, category, color, origin: item.origin, ts: Date.now()
    });
    this.report(); this.debug();
    this._outTimer = setTimeout(() => {
      this._outTimer = null;
      if (!this.container) return;
      this.container.classList.remove('shoutout-in');
      this.container.classList.add('shoutout-out');
      this._endTimer = setTimeout(() => {
        this._endTimer = null;
        if (this.container) {
          this.container.classList.add('hidden');
          this.container.classList.remove('shoutout-out');
          this.container.innerHTML = '';
        }
        this.current = null;
        this.isPlaying = false;
        this.playNext();
      }, OUT_MS);
    }, this.config.duration * 1000);
  },

  skip() {
    if (!this.isPlaying && !this.current) return false;
    this._playToken++;
    this._clearTimers();
    if (this.container) {
      this.container.classList.add('hidden');
      this.container.classList.remove('shoutout-in', 'shoutout-out');
      this.container.innerHTML = '';
    }
    this.current = null;
    this.isPlaying = false;
    this.playNext();
    return true;
  },

  clearQueue() {
    const n = this.queue.length;
    this.queue = [];
    console.log(`[Shoutout:${SOURCE}] Очередь очищена: ${n}`);
    this.report();
    return n;
  },

  playSound(origin) {
    if (!this.config.soundEnabled || this.config.volume <= 0) return;
    if (document.hidden) return;
    if (origin !== 'test' && IS_PREVIEW) return;
    const now = Date.now();
    if (now - this._lastSoundAt < 150) return;
    this._lastSoundAt = now;
    try {
      const audio = new Audio(SOUND_PATH);
      audio.volume = Math.max(0, Math.min(1, this.config.volume / 100));
      audio.onerror = () => console.warn('[Shoutout] Нет файла звука:', SOUND_PATH);
      audio.onended = () => { audio.src = ''; };
      audio.play().catch(e => console.warn('[Shoutout] Звук не проигрался:', e && e.message));
    } catch (e) {
      console.warn('[Shoutout] Audio не создан:', e);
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
    WidgetCore.sendAction('SHOUTOUT_STATE', {
      source: SOURCE,
      playing: this.isPlaying,
      current: this.current ? {
        user: this.current.user,
        displayName: this.current.displayName,
        followers: this.current.followers,
        category: this.current.category,
        color: this.current.color,
        avatar: this.current.avatar
      } : null,
      queue: this.queue.length,
      shown: this.shown,
      dropped: this.dropped,
      duration: c.duration,
      soundEnabled: c.soundEnabled,
      volume: c.volume,
      master: WidgetCore.isMaster,
      lastError: this.lastError,
      ts: now
    });
    this.debug();
  },

  handleAction(action, payload = {}) {
    if (action === 'SHOUTOUT_REQUEST_STATE') { this.report(true); return; }
    if (action === 'SHOUTOUT_SKIP') { this.skip(); return; }
    if (action === 'SHOUTOUT_CLEAR') { this.clearQueue(); return; }
    if (action === 'TEST_SHOUTOUT' || action === 'SHOUTOUT_EMIT') {
      const target = String(payload.target || 'all').toLowerCase();
      this.lastAction = action;
      this.lastTarget = target;
      console.log(`[Shoutout:${SOURCE}] Получено ${action} target=${target} user=${payload.user}`);
      if (target !== 'all' && target !== SOURCE) {
        this.lastAdd = false;
        console.log(`[Shoutout:${SOURCE}] Отфильтровано: target=${target} ≠ ${SOURCE}`);
        this.debug();
        return;
      }
      this.add(payload.user, 'test', payload.emitId || null);
    }
  },

  handleChat(cmd, args) {
    if (cmd === '!so' || cmd === '!shoutout') {
      if (args && args[0]) this.add(args[0], 'chat');
      return;
    }
    if (cmd === '!soskip') { this.skip(); return; }
    if (cmd === '!soclear') { this.clearQueue(); return; }
    if (cmd === '!sodur') {
      if (!WidgetCore.isMaster) return;
      const v = clampInt(args[0], LIMITS.duration[0], LIMITS.duration[1], NaN);
      if (!isNaN(v)) {
        WidgetCore.updateWidgetConfig('shoutout', { duration: v });
        console.log(`[Shoutout] !sodur → ${v}s`);
      }
    }
  }
};

Dbg.init();
window.addEventListener('error', (e) => {
  console.error('[Shoutout] Необработанная ошибка:', e.message);
  Dbg.set('ОШИБКА: ' + e.message);
});

if (!AppShoutout.container) {
  console.error('[Shoutout] В DOM нет #shoutout-container — проверь widgets/shoutout/index.html');
  Dbg.set('НЕТ КОНТЕЙНЕРА');
} else {
  WidgetCore.init({
    widgetId: 'shoutout',
    source: SOURCE,
    onConfigUpdate: (config) => {
      if (config?.widgets?.shoutout) AppShoutout.applyConfig(config.widgets.shoutout);
    },
    onSocketOpen: () => AppShoutout.report(true),
    onWidgetAction: (action, payload) => AppShoutout.handleAction(action, payload),
    onTwitchCommand: (cmd, args) => AppShoutout.handleChat(cmd, args)
  });
  setInterval(() => AppShoutout.report(true), HEARTBEAT_MS);
  setTimeout(() => AppShoutout.report(true), 600);
  // Как у алертов: ?debug=1 сразу показывает тестовую карточку —证明 рендер в OBS работает независимо от шины.
  if (DEBUG) setTimeout(() => AppShoutout.add('DebugUser', 'test'), 900);
  console.log(`[Shoutout] v4 запущен (${SOURCE}): офлайн-фолбэк + трассировка действий`);
}