/* ФАЙЛ: widgets/startscreen/script.js — v2 (WidgetCore, телеметрия STARTSCREEN_STATE, лаборатория таймера,
   мастер-команды, безопасный текст; отсчёт не сбрасывается при смене оформления) */
import { WidgetCore } from '../shared/WidgetCore.js';
import { normalizeStart, START_DEFAULTS, fmtClock, sceneTextToHtml } from '../shared/sceneScreens.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;

const Dbg = {
  el: null,
  init() {
    if (!DEBUG) return;
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.92);border:1px solid #ff007f;color:#ff007f;font:700 12px/1.5 monospace;pointer-events:none;';
    document.body.appendChild(this.el);
    this.set('загрузка…');
  },
  set(t) { if (this.el) this.el.textContent = `STARTSCREEN ${SOURCE} · ${t}`; }
};

const AppStart = {
  els: {
    line1: document.getElementById('line1'),
    line2: document.getElementById('line2'),
    line3: document.getElementById('line3'),
    timer: document.getElementById('starting-timer'),
    status: document.getElementById('status-text'),
    footer: document.getElementById('footer-text'),
    chatTitle: document.getElementById('chat-title-text'),
    chatHint: document.getElementById('chat-hint-text'),
    chatPanel: document.getElementById('chat-panel'),
    mainPanel: document.getElementById('main-panel')
  },
  config: normalizeStart({}),
  remaining: START_DEFAULTS.timerMinutes * 60,
  running: false,
  done: false,
  paused: false,
  _configuredMinutes: null,
  _tick: null,
  _lastReport: 0,
  _reportTimer: null,

  init() {
    this.applyConfig({});
    window.addEventListener('pagehide', () => this.stopTick());
    console.log(`[StartScreen] v2 запущен (${SOURCE}): телеметрия + лаборатория таймера`);
  },

  applyConfig(raw) {
    const c = normalizeStart(raw);
    const minutesChanged = this._configuredMinutes !== c.timerMinutes;
    this.config = c;
    const root = document.documentElement;
    root.style.setProperty('--accent-pink', c.accentPink);
    root.style.setProperty('--accent-green', c.accentGreen);
    this.put(this.els.line1, c.text1);
    this.put(this.els.line2, c.text2);
    this.put(this.els.line3, c.text3);
    this.put(this.els.status, c.statusText);
    this.put(this.els.footer, c.footerText);
    this.put(this.els.chatTitle, c.chatTitle);
    this.put(this.els.chatHint, c.chatHint);
    if (this.els.chatPanel) this.els.chatPanel.classList.toggle('is-hidden', !c.showChatPanel);
    if (minutesChanged) {
      this._configuredMinutes = c.timerMinutes;
      this.setRemaining(c.timerMinutes * 60, true);
    }
    this.renderTimer();
    this.report();
    this.debug();
  },

  put(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  },

  stopTick() {
    if (this._tick) { clearInterval(this._tick); this._tick = null; }
  },

  setRemaining(seconds, autoplay) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    this.remaining = s;
    this.done = s <= 0;
    this.paused = false;
    this.running = Boolean(autoplay) && s > 0;
    this.stopTick();
    if (this.running) {
      this._tick = setInterval(() => this.tick(), 1000);
    }
    this.renderTimer();
    this.report(true);
    this.debug();
  },

  tick() {
    if (this.paused || !this.running) return;
    this.remaining = Math.max(0, this.remaining - 1);
    if (this.remaining <= 0) {
      this.running = false;
      this.done = true;
      this.stopTick();
    }
    this.renderTimer();
    this.report();
  },

  setPaused(p) {
    if (this.done || this.remaining <= 0) return;
    this.paused = Boolean(p);
    this.running = !this.paused;
    this.stopTick();
    if (this.running) this._tick = setInterval(() => this.tick(), 1000);
    this.renderTimer();
    this.report(true);
  },

  renderTimer() {
    const el = this.els.timer;
    if (!el) return;
    const text = this.done ? (this.config.doneText || 'ПОГНАЛИ!') : fmtClock(this.remaining);
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('timer-done', this.done);
    el.classList.toggle('timer-paused', this.paused);
  },

  replay() {
    const el = this.els.mainPanel;
    if (!el) return;
    el.classList.remove('scene-in');
    void el.offsetWidth;
    el.classList.add('scene-in');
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
    WidgetCore.sendAction('STARTSCREEN_STATE', {
      source: SOURCE,
      kind: 'start',
      text1: c.text1, text2: c.text2, text3: c.text3,
      statusText: c.statusText, footerText: c.footerText, doneText: c.doneText,
      chatTitle: c.chatTitle, chatHint: c.chatHint,
      showChatPanel: c.showChatPanel,
      accentPink: c.accentPink, accentGreen: c.accentGreen,
      minutes: c.timerMinutes,
      remaining: this.remaining,
      running: this.running,
      paused: this.paused,
      done: this.done,
      master: WidgetCore.isMaster,
      ts: now
    });
    this.debug();
  },

  debug() {
    if (!DEBUG) return;
    Dbg.set(`remaining=${this.remaining} running=${this.running} paused=${this.paused} done=${this.done} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'}`);
  },

  scoped(payload) {
    const target = String((payload && payload.target) || 'all').toLowerCase();
    return target === 'all' || target === SOURCE;
  },

  handleAction(action, payload = {}) {
    if (action === 'STARTSCREEN_REQUEST_STATE') { this.report(true); return; }
    if (action === 'STARTSCREEN_TEST') { if (this.scoped(payload)) this.replay(); return; }
    if (action === 'STARTSCREEN_TIMER_RESTART') {
      if (!this.scoped(payload)) return;
      const minutes = payload.minutes === undefined ? this.config.timerMinutes : Number(payload.minutes);
      this.setRemaining(Math.max(0, minutes) * 60, true);
      console.log(`[StartScreen:${SOURCE}] Отсчёт перезапущен: ${minutes} мин`);
      return;
    }
    if (action === 'STARTSCREEN_TIMER_SET') {
      if (!this.scoped(payload)) return;
      this.setRemaining(Number(payload.seconds) || 0, true);
      return;
    }
    if (action === 'STARTSCREEN_TIMER_PAUSE') {
      if (!this.scoped(payload)) return;
      this.setPaused(payload.paused);
    }
  },

  handleChat(cmd, args) {
    if (cmd === '!startreset') { this.setRemaining(this.config.timerMinutes * 60, true); return; }
    if (cmd === '!timer' && (args[0] || '').toLowerCase() === 'reset') {
      this.setRemaining(this.config.timerMinutes * 60, true);
      return;
    }
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.startscreen || {}) };
    const text = (args || []).join(' ').trim();
    let changed = false;
    if (cmd === '!st1' && text) { conf.text1 = text; changed = true; }
    else if (cmd === '!st2' && text) { conf.text2 = text; changed = true; }
    else if (cmd === '!st3' && text) { conf.text3 = text; changed = true; }
    else if (cmd === '!timer') {
      const n = parseInt(args[0], 10);
      if (!isNaN(n)) { conf.timerMinutes = Math.max(0, Math.min(180, n)); changed = true; }
    } else if (cmd === '!sc1' || cmd === '!sc2') {
      let h = String(args[0] || '').trim();
      if (!h) return;
      if (!h.startsWith('#')) h = '#' + h;
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) {
        conf[cmd === '!sc1' ? 'accentPink' : 'accentGreen'] = h;
        changed = true;
      }
    }
    if (changed) {
      WidgetCore.updateWidgetConfig('startscreen', conf);
      console.log(`[StartScreen] ${cmd} применена`);
    }
  }
};

Dbg.init();
window.addEventListener('error', (e) => {
  console.error('[StartScreen] Ошибка:', e.message);
  Dbg.set('ОШИБКА: ' + e.message);
});

if (!AppStart.els.timer) {
  console.error('[StartScreen] В DOM нет #starting-timer — проверь widgets/startscreen/index.html');
  Dbg.set('НЕТ РАЗМЕТКИ');
} else {
  AppStart.init();
  WidgetCore.init({
    widgetId: 'startscreen',
    source: SOURCE,
    onConfigUpdate: (config) => { if (config?.widgets?.startscreen) AppStart.applyConfig(config.widgets.startscreen); },
    onSocketOpen: () => AppStart.report(true),
    onWidgetAction: (action, payload) => AppStart.handleAction(action, payload),
    onTwitchCommand: (cmd, args) => AppStart.handleChat(cmd, args)
  });
  setInterval(() => AppStart.report(true), HEARTBEAT_MS);
  setTimeout(() => AppStart.report(true), 600);
  if (DEBUG) setTimeout(() => AppStart.setRemaining(10, true), 1200);
}