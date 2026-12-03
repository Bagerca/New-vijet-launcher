/* ФАЙЛ: widgets/goal/script.js — v3 (профиль канала через общий хаб Twitch; телеметрия и визуал сохранены) */
import { WidgetCore } from '../shared/WidgetCore.js';
import { TwitchHub } from '../shared/twitchHub.js';
import { icons } from '../../js/utils/icons.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const POLL_MS = 30000;
const HEARTBEAT_MS = 5000;

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  if (isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
function isTrue(v) { return v === true || String(v) === 'true'; }
function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

const GoalModule = {
  container: document.getElementById('goal-container'),
  barEl: document.getElementById('goal-bar-fill'),
  currentEl: document.getElementById('goal-current'),
  maxEl: document.getElementById('goal-max'),
  titleEl: document.getElementById('goal-title-el'),
  iconEl: document.getElementById('goal-icon'),
  realFollowers: -1,
  displayFollowers: 0,
  simulated: null,
  animationFrameId: null,
  target: 200,
  title: 'ФОЛЛОВЕРЫ:',
  color: '#00ff66',
  active: true,
  channel: '',
  _booted: false,
  _lastReport: 0,
  _reportTimer: null,

  init() {
    if (this.iconEl) this.iconEl.innerHTML = icons.target();
    setInterval(() => this.fetchData(), POLL_MS);
    setInterval(() => this.report(true), HEARTBEAT_MS);
    console.log(`[Goal:${SOURCE}] v3 запущен (общий хаб Twitch + телеметрия)`);
  },

  applyConfig(conf, channel) {
    if (channel) this.channel = channel;
    if (!conf || !this.container) return;
    this.active = conf.isActive === undefined ? true : isTrue(conf.isActive);
    this.target = clampInt(conf.goalTarget, 1, 1000000, 200);
    this.title = String(conf.goalTitle ?? 'ФОЛЛОВЕРЫ:');
    this.color = normalizeHex(conf.goalColor, '#00ff66');
    this.container.style.setProperty('--goal-color', this.color);
    if (this.titleEl) this.titleEl.textContent = this.title;
    if (this.maxEl) this.maxEl.textContent = String(this.target);
    this.applyVisibility();
    this.refreshProgress(!this._booted);
    this.report();
  },

  applyVisibility() {
    if (!this.container) return;
    if (this.active) {
      if (this.container.classList.contains('is-hidden')) {
        this.container.classList.remove('is-hidden');
        // Перезапуск входной анимации после скрытия.
        this.container.style.animation = 'none';
        void this.container.offsetWidth;
        this.container.style.animation = '';
      }
    } else {
      this.container.classList.add('is-hidden');
    }
  },

  effectiveFollowers() {
    return this.simulated !== null ? this.simulated : Math.max(0, this.realFollowers);
  },

  /** Профиль берётся из общего хаба: сервер уже опросил Twitch для всех виджетов. */
  async fetchData() {
    if (!this.channel) return;
    const clean = this.channel.replace(/[@#]/g, '').trim().toLowerCase();
    const user = await TwitchHub.getUser(clean);
    if (!user || user.followers === null || user.followers === undefined) return;

    const followers = Math.max(0, Number(user.followers) || 0);
    const prev = this.realFollowers;
    this.realFollowers = followers;

    if (prev >= 0 && followers > prev && this.simulated === null) {
      WidgetCore.sendAction('GOAL_GAIN', { source: SOURCE, delta: followers - prev, followers, ts: Date.now() });
    }
    if (this.simulated === null) this.refreshProgress(prev < 0);
    this.report();
  },

  refreshProgress(force) {
    if (!this.container) return;
    const value = this.effectiveFollowers();
    const percent = Math.min(100, (value / Math.max(1, this.target)) * 100);
    if (this.barEl) this.barEl.style.width = `${percent}%`;
    this.container.classList.toggle('goal-completed', value >= this.target);
    this.container.classList.toggle('is-sim', this.simulated !== null);
    this.animateValue(value, force);
  },

  animateValue(targetValue, forceUpdate = false) {
    if (!this.currentEl) return;
    const startValue = this.displayFollowers;
    const isFirstLoad = !this._booted || forceUpdate;
    if (!isFirstLoad && startValue < targetValue && this.iconEl) {
      this.iconEl.classList.remove('icon-beat');
      void this.iconEl.offsetWidth;
      this.iconEl.classList.add('icon-beat');
    }
    const diff = Math.abs(targetValue - startValue);
    const duration = diff <= 1 ? 400 : Math.min(1500, Math.max(600, diff * 50));
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      this.displayFollowers = Math.floor(startValue + (targetValue - startValue) * ease);
      this.currentEl.innerText = String(this.displayFollowers);
      if (progress < 1) {
        this.animationFrameId = requestAnimationFrame(step);
      } else {
        this.displayFollowers = targetValue;
        this.currentEl.innerText = String(targetValue);
        if (!isFirstLoad && diff > 0) {
          this.currentEl.classList.add('pop-text');
          setTimeout(() => this.currentEl.classList.remove('pop-text'), 300);
        }
      }
    };

    cancelAnimationFrame(this.animationFrameId);
    this.animationFrameId = requestAnimationFrame(step);
    this._booted = true;
  },

  simulate(value) {
    this.simulated = value === null ? null : clampInt(value, 0, 1000000, 0);
    this.refreshProgress(false);
    this.report(true);
  },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 300) {
      if (this._reportTimer) return;
      this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 320);
      return;
    }
    this._lastReport = now;
    const followers = this.effectiveFollowers();
    WidgetCore.sendAction('GOAL_STATE', {
      source: SOURCE,
      active: this.active,
      followers,
      realFollowers: Math.max(0, this.realFollowers),
      simulated: this.simulated !== null,
      target: this.target,
      title: this.title,
      color: this.color,
      percent: Math.min(100, (followers / Math.max(1, this.target)) * 100),
      completed: followers >= this.target,
      channel: this.channel || null,
      ts: now
    });
  },

  handleAction(action, payload = {}) {
    if (action === 'GOAL_REQUEST_STATE') { this.report(true); return; }
    if (action === 'GOAL_SIMULATE') {
      const scope = String(payload.target || 'preview');
      if (scope !== 'all' && scope !== SOURCE) return;
      this.simulate(payload.followers === null || payload.followers === undefined ? null : Number(payload.followers));
    }
  },

  handleChat(cmd, args) {
    // Команды приходят и мастеру, и слейвам через шину — пишет только мастер.
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.goal || {}) };
    let changed = false;

    if (cmd === '!goalshow') {
      const arg = (args[0] || '').toLowerCase();
      const cur = conf.isActive === undefined ? true : isTrue(conf.isActive);
      conf.isActive = arg === 'on' ? true : (arg === 'off' ? false : !cur);
      changed = true;
    } else if (cmd === '!goal') {
      const n = parseInt(args[0], 10);
      if (!isNaN(n)) { conf.goalTarget = Math.max(1, Math.min(1000000, n)); changed = true; }
    } else if (cmd === '!goaltext') {
      const text = (args || []).join(' ').trim();
      if (text) { conf.goalTitle = text; changed = true; }
    } else if (cmd === '!goalc') {
      const hex = normalizeHex(args[0], null);
      if (hex) { conf.goalColor = hex; changed = true; }
    }

    if (changed) {
      WidgetCore.updateWidgetConfig('goal', conf);
      console.log(`[Goal] ${cmd} применена`);
    }
  }
};

GoalModule.init();

WidgetCore.init({
  widgetId: 'goal',
  source: SOURCE,
  onConfigUpdate: (config) => {
    if (config?.widgets?.goal) GoalModule.applyConfig(config.widgets.goal, config.twitchChannel);
  },
  onSocketOpen: () => GoalModule.report(true),
  onWidgetAction: (action, payload) => GoalModule.handleAction(action, payload),
  onTwitchCommand: (cmd, args) => GoalModule.handleChat(cmd, args)
});