/* ФАЙЛ: widgets/ticker/script.js — v2.1 (целостность: восстановлены escape переносов строки в разборе ленты и в !tickeradd) */
import { WidgetCore } from '../shared/WidgetCore.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const FIRST_SHOW_MS = 1200;

function clampInt(v, min, max, fb) { const n = parseInt(v, 10); return isNaN(n) ? fb : Math.max(min, Math.min(max, n)); }
function isTrue(v) { return v === true || String(v) === 'true'; }

function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'")
    .trim();
}

const AppTicker = {
  container: document.getElementById('ticker-container'),
  maskEl: document.getElementById('ticker-mask'),
  textEl: document.getElementById('ticker-text'),
  badgeTextEl: document.getElementById('ticker-badge-text'),
  badgeDotEl: document.querySelector('#ticker-badge .t-dot'),
  priorityQueue: [],
  messageBagRaw: [],
  messageBag: [],
  state: 0,
  current: null,
  currentIsPriority: false,
  intervalTimerId: null,
  textMotionTimerId: null,
  hideTimerId: null,
  active: true,
  speed: 120,
  intervalMs: 60000,
  badgeText: 'ИНФО',
  accentColor: '#00ff66',
  shuffle: true,
  shown: 0,
  priorityShown: 0,
  nextAt: 0,
  showStart: 0,
  showUntil: 0,
  _booted: false,
  _msgSig: '',
  _lastReport: 0,
  _reportTimer: null,

  init() {
    setInterval(() => this.report(true), HEARTBEAT_MS);
    console.log(`[Ticker:${SOURCE}] v2.1 запущен (WidgetCore + телеметрия)`);
  },

  applyConfig(conf) {
    if (!conf || !this.container) return;
    this.active = conf.isActive === undefined ? true : isTrue(conf.isActive);
    this.speed = clampInt(conf.speed, 20, 600, 120);
    this.intervalMs = clampInt(conf.interval, 5, 600, 60) * 1000;
    this.badgeText = String(conf.badgeText ?? 'ИНФО');
    this.accentColor = normalizeHex(conf.accentColor, '#00ff66');
    this.shuffle = conf.shuffle === undefined ? true : isTrue(conf.shuffle);

    const raw = String(conf.messages ?? '').split(/\r?\n/).map(m => m.trim()).filter(Boolean);
    const sig = JSON.stringify(raw);
    if (sig !== this._msgSig) {
      this._msgSig = sig;
      this.messageBagRaw = raw;
      this.fillBag();
    }

    if (!this.active) {
      this.stopAll();
      this.report();
      return;
    }

    if (this.state === 0 && this.priorityQueue.length === 0) {
      if (!this._booted) {
        this._booted = true;
        clearTimeout(this.intervalTimerId);
        this.nextAt = Date.now() + FIRST_SHOW_MS;
        this.intervalTimerId = setTimeout(() => this.playNext(), FIRST_SHOW_MS);
      } else {
        this.scheduleNext();
      }
    }
    this.report();
  },

  stopAll() {
    clearTimeout(this.intervalTimerId);
    clearTimeout(this.textMotionTimerId);
    clearTimeout(this.hideTimerId);
    this.intervalTimerId = this.textMotionTimerId = this.hideTimerId = null;
    this.state = 0;
    this.current = null;
    this.currentIsPriority = false;
    this.nextAt = 0;
    this.showStart = 0;
    this.showUntil = 0;
    if (this.container) {
      this.container.classList.add('hidden');
      this.container.classList.remove('visible', 'is-leaving');
    }
  },

  fillBag() {
    let msgs = [...(this.messageBagRaw || [])];
    if (msgs.length === 0) msgs = ["<span class='t-highlight'>ИНФО</span> Добавьте сообщения в дашборде."];
    if (this.shuffle) {
      for (let i = msgs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [msgs[i], msgs[j]] = [msgs[j], msgs[i]];
      }
    }
    this.messageBag = msgs;
  },

  getDefaultMessage() {
    if (this.messageBag.length === 0) this.fillBag();
    const msg = this.messageBag.pop();
    return { html: msg, badge: this.badgeText, color: this.accentColor, priority: false };
  },

  scheduleNext() {
    clearTimeout(this.intervalTimerId);
    this.nextAt = Date.now() + this.intervalMs;
    this.intervalTimerId = setTimeout(() => {
      if (this.state === 0 && this.priorityQueue.length === 0) this.playNext();
    }, this.intervalMs);
    this.report();
  },

  forceShowImmediate(msg, badgeName, color) {
    if (!this.active) return;
    this.priorityQueue.push({ html: String(msg || ''), badge: String(badgeName || 'АЛЕРТ'), color: normalizeHex(color, '#ff007f'), priority: true });
    if (this.state === 0) this.playNext();
    else if (this.state === 1 && !this.currentIsPriority) this.interrupt();
    this.report();
  },

  interrupt() {
    if (this.state !== 1) return;
    this.state = 2;
    clearTimeout(this.textMotionTimerId);
    clearTimeout(this.hideTimerId);
    this.textEl.style.transition = 'none';
    this.container.classList.remove('visible');
    this.container.classList.add('is-leaving');
    setTimeout(() => {
      this.container.classList.add('hidden');
      this.container.classList.remove('is-leaving');
      this.state = 0;
      this.playNext();
    }, 600);
  },

  playNext() {
    if (this.state !== 0 || !this.active) return;
    this.state = 1;
    clearTimeout(this.intervalTimerId);
    this.nextAt = 0;

    let item;
    if (this.priorityQueue.length > 0) { item = this.priorityQueue.shift(); this.currentIsPriority = true; }
    else { item = this.getDefaultMessage(); this.currentIsPriority = false; }
    this.current = item;

    this.badgeTextEl.innerText = item.badge;
    this.badgeDotEl.style.backgroundColor = item.color;
    this.badgeDotEl.style.boxShadow = `0 0 10px ${item.color}`;
    this.textEl.innerHTML = item.html;
    this.textEl.style.transition = 'none';

    this.container.classList.remove('hidden', 'is-leaving');
    void this.container.offsetWidth;

    const maskWidth = this.maskEl.offsetWidth;
    const textWidth = this.textEl.scrollWidth;
    this.textEl.style.transform = `translate3d(${maskWidth}px, 0, 0)`;
    void this.textEl.offsetWidth;

    const distance = maskWidth + textWidth;
    const duration = distance / Math.max(20, this.speed);
    this.showStart = Date.now();
    this.showUntil = this.showStart + 800 + duration * 1000 + 200;

    this.container.classList.add('visible');
    this.textMotionTimerId = setTimeout(() => {
      this.textEl.style.transition = `transform ${duration}s linear`;
      this.textEl.style.transform = `translate3d(-${textWidth + 50}px, 0, 0)`;
    }, 800);
    this.hideTimerId = setTimeout(() => this.hideTicker(), 800 + duration * 1000 + 200);

    this.shown++;
    if (item.priority) this.priorityShown++;

    WidgetCore.sendAction('TICKER_SHOWN', {
      source: SOURCE,
      text: stripHtml(item.html),
      badge: item.badge,
      color: item.color,
      priority: !!item.priority,
      duration: Math.round(duration + 1),
      ts: Date.now()
    });
    this.report();
  },

  hideTicker() {
    if (this.state !== 1) return;
    this.state = 2;
    this.container.classList.remove('visible');
    this.container.classList.add('is-leaving');
    setTimeout(() => {
      this.container.classList.add('hidden');
      this.container.classList.remove('is-leaving');
      this.state = 0;
      this.current = null;
      this.showStart = 0;
      this.showUntil = 0;
      if (this.priorityQueue.length > 0) this.playNext();
      else this.scheduleNext();
    }, 600);
  },

  skipCurrent() {
    if (this.state === 1) this.hideTicker();
    else if (this.state === 0) this.playNext();
  },

  nextNow() {
    if (this.state === 0) this.playNext();
    else if (this.state === 1) this.interrupt();
  },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 300) {
      if (this._reportTimer) return;
      this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 320);
      return;
    }
    this._lastReport = now;
    WidgetCore.sendAction('TICKER_STATE', {
      source: SOURCE,
      active: this.active,
      state: this.state === 1 ? 'showing' : (this.state === 2 ? 'leaving' : 'idle'),
      current: this.current ? { text: stripHtml(this.current.html), badge: this.current.badge, color: this.current.color, priority: !!this.current.priority } : null,
      queue: this.priorityQueue.length,
      bagLeft: this.messageBag.length,
      total: this.messageBagRaw.length,
      speed: this.speed,
      interval: Math.round(this.intervalMs / 1000),
      shuffle: this.shuffle,
      badgeText: this.badgeText,
      accentColor: this.accentColor,
      shown: this.shown,
      priorityShown: this.priorityShown,
      nextAt: this.nextAt,
      showStart: this.showStart,
      showUntil: this.showUntil,
      ts: now
    });
  },

  handleAction(action, payload = {}) {
    if (action === 'TICKER_REQUEST_STATE') { this.report(true); return; }
    if (action === 'TICKER_CUSTOM') { this.forceShowImmediate(payload.msg, payload.badge, payload.color); return; }
    if (action === 'TICKER_SKIP') { this.skipCurrent(); return; }
    if (action === 'TICKER_NEXT') { this.nextNow(); return; }
  },

  handleChat(cmd, args) {
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.ticker || {}) };
    const arg = (args[0] || '').toLowerCase();
    let changed = false;

    if (cmd === '!ticker') {
      const cur = conf.isActive === undefined ? true : isTrue(conf.isActive);
      conf.isActive = arg === 'on' ? true : (arg === 'off' ? false : !cur);
      changed = true;
    } else if (cmd === '!tickerspd') {
      const n = parseInt(args[0], 10);
      if (!isNaN(n)) { conf.speed = clampInt(n, 20, 600, 120); changed = true; }
    } else if (cmd === '!tickerint') {
      const n = parseInt(args[0], 10);
      if (!isNaN(n)) { conf.interval = clampInt(n, 5, 600, 60); changed = true; }
    } else if (cmd === '!tickermsg') {
      const text = (args || []).join(' ').trim();
      if (text) { conf.messages = esc(text); changed = true; }
    } else if (cmd === '!tickeradd') {
      const text = (args || []).join(' ').trim();
      if (text) { conf.messages = String(conf.messages || '') + (conf.messages ? '\n' : '') + esc(text); changed = true; }
    } else if (cmd === '!tickerforce') {
      const text = (args || []).join(' ').trim();
      if (text) WidgetCore.sendAction('TICKER_CUSTOM', { msg: esc(text), badge: 'ЧАТ', color: this.accentColor });
      return;
    }

    if (changed) {
      WidgetCore.updateWidgetConfig('ticker', conf);
      console.log(`[Ticker] ${cmd} применена`);
    }
  }
};

AppTicker.init();

WidgetCore.init({
  widgetId: 'ticker',
  source: SOURCE,
  onConfigUpdate: (config) => {
    if (config?.widgets?.ticker) AppTicker.applyConfig(config.widgets.ticker);
  },
  onSocketOpen: () => AppTicker.report(true),
  onWidgetAction: (action, payload) => AppTicker.handleAction(action, payload),
  onTwitchCommand: (cmd, args) => AppTicker.handleChat(cmd, args)
});