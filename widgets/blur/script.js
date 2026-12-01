/* ФАЙЛ: widgets/blur/script.js — v2 (телеметрия BLUR_STATE, master-guard команд, валидация hex; визуал пака без изменений) */
import { icons } from '../../js/utils/icons.js';
import { WidgetCore } from '../shared/WidgetCore.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const TITLE_MAX = 48;
const SUB_MAX = 80;
const DEFAULTS = {
  enabled: false,
  title: 'ПРИВАТНЫЙ РЕЖИМ',
  subtitle: 'Экран временно скрыт',
  accentColor: '#ff007f'
};

function isTrue(v) { return v === true || String(v) === 'true'; }

function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}

function hexToRgb(hex) {
  const h = normalizeHex(hex, DEFAULTS.accentColor).slice(1);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  return {
    enabled: c.enabled === undefined ? DEFAULTS.enabled : isTrue(c.enabled),
    title: String(c.title ?? DEFAULTS.title).slice(0, TITLE_MAX),
    subtitle: String(c.subtitle ?? DEFAULTS.subtitle).slice(0, SUB_MAX),
    accentColor: normalizeHex(c.accentColor, DEFAULTS.accentColor)
  };
}

const AppBlur = {
  container: document.getElementById('screen-blur-overlay'),
  titleEl: document.getElementById('blur-title-el'),
  subEl: document.getElementById('blur-sub-el'),
  iconSlot: document.getElementById('blur-icon-slot'),
  config: normalize({}),
  _lastReport: 0,
  _reportTimer: null,

  init() {
    if (this.iconSlot) this.iconSlot.innerHTML = icons.lock();
  },

  applyConfig(raw) {
    if (!this.container) return;
    this.config = normalize(raw);
    const c = this.config;
    if (this.titleEl && this.titleEl.textContent !== c.title) this.titleEl.textContent = c.title;
    if (this.subEl && this.subEl.textContent !== c.subtitle) this.subEl.textContent = c.subtitle;
    document.documentElement.style.setProperty('--blur-rgb', hexToRgb(c.accentColor));
    this.container.classList.toggle('blur-active', c.enabled);
    this.report();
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
    WidgetCore.sendAction('BLUR_STATE', {
      source: SOURCE,
      enabled: c.enabled,
      title: c.title,
      subtitle: c.subtitle,
      accentColor: c.accentColor,
      master: WidgetCore.isMaster,
      ts: now
    });
  },

  handleAction(action) {
    if (action === 'BLUR_REQUEST_STATE') this.report(true);
  },

  handleChat(cmd, args) {
    // Команды приходят и мастеру, и слейвам через шину — пишет только мастер.
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.blur || {}) };
    let changed = false;
    if (cmd === '!blur' || cmd === '!блюр') {
      const arg = (args[0] || '').toLowerCase();
      const cur = conf.enabled === undefined ? DEFAULTS.enabled : isTrue(conf.enabled);
      conf.enabled = arg === 'on' ? true : (arg === 'off' ? false : !cur);
      changed = true;
    } else if (cmd === '!blurtitle') {
      const text = (args || []).join(' ').trim();
      if (text) { conf.title = text.slice(0, TITLE_MAX); changed = true; }
    } else if (cmd === '!blursub') {
      const text = (args || []).join(' ').trim();
      if (text) { conf.subtitle = text.slice(0, SUB_MAX); changed = true; }
    } else if (cmd === '!blurc') {
      const hex = normalizeHex(args[0], null);
      if (hex) { conf.accentColor = hex; changed = true; }
    }
    if (changed) {
      WidgetCore.updateWidgetConfig('blur', conf);
      console.log(`[Blur:${SOURCE}] ${cmd} применена`);
    }
  }
};

AppBlur.init();

if (!AppBlur.container) {
  console.error('[Blur] В DOM нет #screen-blur-overlay — проверь widgets/blur/index.html');
} else {
  WidgetCore.init({
    widgetId: 'blur',
    source: SOURCE,
    onConfigUpdate: (config) => {
      if (config?.widgets?.blur) AppBlur.applyConfig(config.widgets.blur);
    },
    onSocketOpen: () => AppBlur.report(true),
    onWidgetAction: (action) => AppBlur.handleAction(action),
    onTwitchCommand: (cmd, args) => AppBlur.handleChat(cmd, args)
  });
  setInterval(() => AppBlur.report(true), HEARTBEAT_MS);
  setTimeout(() => AppBlur.report(true), 600);
  console.log(`[Blur] v2 запущен (${SOURCE}): телеметрия + master-guard`);
}