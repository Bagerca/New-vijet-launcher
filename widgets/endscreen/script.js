/* ФАЙЛ: widgets/endscreen/script.js — v2 (WidgetCore, телеметрия ENDSCREEN_STATE, sanitize вместо innerHTML,
   мастер-команды !endtitle/!endsub/!ec1/!ec2, размер заголовка) */
import { WidgetCore } from '../shared/WidgetCore.js';
import { normalizeEnd, sceneTextToHtml } from '../shared/sceneScreens.js';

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
    this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.92);border:1px solid #ff0050;color:#ff0050;font:700 12px/1.5 monospace;pointer-events:none;';
    document.body.appendChild(this.el);
    this.set('загрузка…');
  },
  set(t) { if (this.el) this.el.textContent = `ENDSCREEN ${SOURCE} · ${t}`; }
};

const AppEnd = {
  els: {
    title: document.getElementById('title-el'),
    subtitle: document.getElementById('subtitle-el'),
    status: document.getElementById('status-text'),
    chatTitle: document.getElementById('chat-title-text'),
    chatHint: document.getElementById('chat-hint-text'),
    chatPanel: document.getElementById('chat-panel'),
    mainPanel: document.getElementById('main-panel')
  },
  config: normalizeEnd({}),
  _lastReport: 0,
  _reportTimer: null,

  init() {
    this.applyConfig({});
    console.log(`[EndScreen] v2 запущен (${SOURCE}): телеметрия + безопасный текст`);
  },

  applyConfig(raw) {
    const c = normalizeEnd(raw);
    this.config = c;
    const root = document.documentElement;
    root.style.setProperty('--accent-pink', c.accentPink);
    root.style.setProperty('--accent-green', c.accentGreen);
    root.style.setProperty('--scene-title-size', `${c.titleSize}px`);
    // Единственный путь в HTML: экранирование + <br>. Сырой конфиг больше не исполняется.
    if (this.els.title) this.els.title.innerHTML = sceneTextToHtml(c.title);
    if (this.els.subtitle) this.els.subtitle.innerHTML = sceneTextToHtml(c.subtitle);
    this.put(this.els.status, c.statusText);
    this.put(this.els.chatTitle, c.chatTitle);
    this.put(this.els.chatHint, c.chatHint);
    if (this.els.chatPanel) this.els.chatPanel.classList.toggle('is-hidden', !c.showChatPanel);
    this.report();
    this.debug();
  },

  put(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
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
    WidgetCore.sendAction('ENDSCREEN_STATE', {
      source: SOURCE,
      kind: 'end',
      title: c.title, subtitle: c.subtitle, titleSize: c.titleSize,
      statusText: c.statusText,
      chatTitle: c.chatTitle, chatHint: c.chatHint,
      showChatPanel: c.showChatPanel,
      accentPink: c.accentPink, accentGreen: c.accentGreen,
      master: WidgetCore.isMaster,
      ts: now
    });
    this.debug();
  },

  debug() {
    if (!DEBUG) return;
    Dbg.set(`titleSize=${this.config.titleSize} chat=${this.config.showChatPanel} master=${WidgetCore.isMaster} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'}`);
  },

  scoped(payload) {
    const target = String((payload && payload.target) || 'all').toLowerCase();
    return target === 'all' || target === SOURCE;
  },

  handleAction(action, payload = {}) {
    if (action === 'ENDSCREEN_REQUEST_STATE') { this.report(true); return; }
    if (action === 'ENDSCREEN_TEST') { if (this.scoped(payload)) this.replay(); }
  },

  handleChat(cmd, args) {
    if (!WidgetCore.isMaster) return;
    const conf = { ...(WidgetCore.globalConfig?.widgets?.endscreen || {}) };
    const text = (args || []).join(' ').trim();
    let changed = false;
    if (cmd === '!endtitle' && text) { conf.title = text; changed = true; }
    else if (cmd === '!endsub' && text) { conf.subtitle = text; changed = true; }
    else if (cmd === '!ec1' || cmd === '!ec2') {
      let h = String(args[0] || '').trim();
      if (!h) return;
      if (!h.startsWith('#')) h = '#' + h;
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h)) {
        conf[cmd === '!ec1' ? 'accentPink' : 'accentGreen'] = h;
        changed = true;
      }
    }
    if (changed) {
      WidgetCore.updateWidgetConfig('endscreen', conf);
      console.log(`[EndScreen] ${cmd} применена`);
    }
  }
};

Dbg.init();
window.addEventListener('error', (e) => {
  console.error('[EndScreen] Ошибка:', e.message);
  Dbg.set('ОШИБКА: ' + e.message);
});

if (!AppEnd.els.title) {
  console.error('[EndScreen] В DOM нет #title-el — проверь widgets/endscreen/index.html');
  Dbg.set('НЕТ РАЗМЕТКИ');
} else {
  AppEnd.init();
  WidgetCore.init({
    widgetId: 'endscreen',
    source: SOURCE,
    onConfigUpdate: (config) => { if (config?.widgets?.endscreen) AppEnd.applyConfig(config.widgets.endscreen); },
    onSocketOpen: () => AppEnd.report(true),
    onWidgetAction: (action, payload) => AppEnd.handleAction(action, payload),
    onTwitchCommand: (cmd, args) => AppEnd.handleChat(cmd, args)
  });
  setInterval(() => AppEnd.report(true), HEARTBEAT_MS);
  setTimeout(() => AppEnd.report(true), 600);
}