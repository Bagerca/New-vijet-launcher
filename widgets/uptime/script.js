/* ФАЙЛ: widgets/uptime/script.js — v3 (статус эфира через общий хаб Twitch; half-capsule и телеметрия сохранены) */
import { WidgetCore } from '../shared/WidgetCore.js';
import { TwitchHub } from '../shared/twitchHub.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 5000;
const POLL_MS = 30000;
const TEST_OFFSET_MS = (1 * 3600 + 23 * 60 + 45) * 1000;

function hexToRgb(hex) {
  let h = (hex || '#ff0050').replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `${isNaN(r) ? 255 : r}, ${isNaN(g) ? 0 : g}, ${isNaN(b) ? 80 : b}`;
}
function isTrue(v) { return v === true || String(v) === 'true'; }
function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

const AppUptime = {
  container: document.getElementById('uptime-container'),
  valueEl: document.getElementById('uptime-value'),
  textEl: document.getElementById('up-text'),
  startTime: null,
  timerInterval: null,
  pollTimer: null,
  isTestMode: false,
  isLive: false,
  isActive: true,
  twitchChannel: '',
  _lastReport: 0,
  _reportTimer: null,

  init() {
    this.pollTimer = setInterval(() => this.fetchStreamStatus(), POLL_MS);
    this.timerInterval = setInterval(() => this.tick(), 1000);
    setInterval(() => this.report(true), HEARTBEAT_MS);
    console.log(`[Uptime:${SOURCE}] v3 запущен (общий хаб Twitch + half-capsule)`);
  },

  applyConfig(config, twitchChannel) {
    this.twitchChannel = twitchChannel || '';
    if (!config || !this.container) return;
    this.isActive = !(config.isActive === false || String(config.isActive) === 'false');
    if (!this.isActive) {
      this.container.classList.add('hidden');
      this.report();
      return;
    }

    const hex = normalizeHex(config.accentColor, '#ff0050');
    document.documentElement.style.setProperty('--uptime-accent', hex);
    document.documentElement.style.setProperty('--uptime-accent-rgb', hexToRgb(hex));

    if (isTrue(config.testMode)) {
      this.enableTestMode();
    } else {
      if (this.isTestMode) {
        this.isTestMode = false;
        this.isLive = false;
        this.startTime = null;
        if (this.valueEl) this.valueEl.innerText = '00:00:00';
      }
      this.fetchStreamStatus();
    }
    this.report();
  },

  setUIState(isLive) {
    if (!this.container || !this.textEl) return;
    if (isLive) {
      this.container.classList.add('is-live');
      this.container.classList.remove('is-offline');
      this.textEl.innerText = 'В ЭФИРЕ';
    } else {
      this.container.classList.add('is-offline');
      this.container.classList.remove('is-live');
      this.textEl.innerText = 'ОФФЛАЙН';
    }
    this.report();
  },

  /** Статус эфира берётся из общего хаба: один опрос канала на все виджеты. */
  async fetchStreamStatus() {
    if (this.isTestMode || !this.twitchChannel || !this.isActive) return;
    const cleanChannel = this.twitchChannel.replace(/[@#]/g, '').trim().toLowerCase();
    const user = await TwitchHub.getUser(cleanChannel);
    if (!user) {
      this.report();
      return;
    }

    if (user.live && user.streamCreatedAt) {
      const started = new Date(user.streamCreatedAt).getTime();
      this.startTime = Number.isFinite(started) ? started : null;
      this.isLive = Boolean(this.startTime);
      this.setUIState(this.isLive);
    } else {
      this.isLive = false;
      this.startTime = null;
      if (this.valueEl) this.valueEl.innerText = '00:00:00';
      this.setUIState(false);
    }

    this.container.classList.remove('hidden');
    this.tick();
    this.report();
  },

  enableTestMode() {
    // Точка отсчёта ставится один раз — конфиг-апдейты не сбрасывают таймер.
    if (!this.isTestMode || !this.startTime) {
      this.startTime = Date.now() - TEST_OFFSET_MS;
    }
    this.isTestMode = true;
    this.isLive = true;
    this.setUIState(true);
    this.container.classList.remove('hidden');
    this.tick();
    this.report();
  },

  elapsedSeconds() {
    if (!this.isLive || !this.startTime) return 0;
    return Math.max(0, Math.floor((Date.now() - this.startTime) / 1000));
  },

  tick() {
    if (!this.isLive || !this.startTime || !this.valueEl) return;
    const elapsed = this.elapsedSeconds();
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor((elapsed % 3600) / 60);
    const seconds = elapsed % 60;
    const pad = (num) => String(num).padStart(2, '0');
    const next = hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
    if (this.valueEl.innerText !== next) this.valueEl.innerText = next;
  },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 400) {
      if (this._reportTimer) return;
      this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 420);
      return;
    }
    this._lastReport = now;
    WidgetCore.sendAction('UPTIME_STATE', {
      source: SOURCE,
      active: this.isActive,
      testMode: this.isTestMode,
      live: this.isLive,
      seconds: this.elapsedSeconds(),
      text: this.valueEl ? this.valueEl.innerText : '00:00:00',
      channel: this.twitchChannel || null,
      ts: now
    });
  },

  handleAction(action) {
    if (action === 'UPTIME_REQUEST_STATE') this.report(true);
  },

  handleChat(cmd, args) {
    // Команды приходят и мастеру, и слейвам через шину — пишет только мастер.
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.uptime || {}) };
    let changed = false;

    if (cmd === '!uptime') {
      const arg = args[0] ? args[0].toLowerCase() : null;
      if (arg === 'on') conf.isActive = true;
      else if (arg === 'off') conf.isActive = false;
      else conf.isActive = !isTrue(conf.isActive === undefined ? true : conf.isActive);
      changed = true;
    } else if (cmd === '!uptimetest') {
      const arg = args[0] ? args[0].toLowerCase() : null;
      if (arg === 'on') conf.testMode = true;
      else if (arg === 'off') conf.testMode = false;
      else conf.testMode = !isTrue(conf.testMode);
      changed = true;
    } else if (cmd === '!uptimec' && args[0]) {
      const hex = normalizeHex(args[0], null);
      if (hex) { conf.accentColor = hex; changed = true; }
    }

    if (changed) {
      WidgetCore.updateWidgetConfig('uptime', conf);
      console.log(`[Uptime] ${cmd} применена`);
    }
  }
};

AppUptime.init();

WidgetCore.init({
  widgetId: 'uptime',
  source: SOURCE,
  onConfigUpdate: (config) => {
    if (config?.widgets?.uptime) AppUptime.applyConfig(config.widgets.uptime, config.twitchChannel);
  },
  onSocketOpen: () => AppUptime.report(true),
  onWidgetAction: (action) => AppUptime.handleAction(action),
  onTwitchCommand: (cmd, args) => AppUptime.handleChat(cmd, args)
});