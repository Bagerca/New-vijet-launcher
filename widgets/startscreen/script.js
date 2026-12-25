/* ФАЙЛ: widgets/startscreen/script.js — v4 (обратный отсчёт удалён)
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v3:
*   Таймер убран целиком: разметка (#starting-timer и разделитель-точка),
*   состояние (remaining / running / paused / done / _configuredMinutes),
*   секундный интервал, обработчики STARTSCREEN_TIMER_* и команды
*   !timer / !startreset. Экран больше не содержит ни одного таймера —
*   ни в DOM, ни в JS, ни в телеметрии.
*   Поля timerMinutes и doneText остались в config.json как legacy
*   (DEPRECATED_FIELDS в data/configContract.js): данные не теряются,
*   но ни один интерфейс их не показывает и не исполняет.
*
* СОХРАНЕНО: приветствие из трёх строк, бейдж статуса, подпись,
* общий колодец чата (shared/sceneChatWell.js), входная анимация карточки,
* телеметрия STARTSCREEN_STATE, мастер-команды !st1/!st2/!st3/!sc1/!sc2,
* безопасный текст через textContent.
*/
import { WidgetCore } from '../shared/WidgetCore.js';
import { normalizeStart, START_DEFAULTS } from '../shared/sceneScreens.js';
import { createChatWell } from '../shared/sceneChatWell.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;

/** Устаревшие действия отсчёта: приходят из старых панелей — молча игнорируем. */
const RETIRED_ACTIONS = new Set([
'STARTSCREEN_TIMER_RESTART',
'STARTSCREEN_TIMER_SET',
'STARTSCREEN_TIMER_PAUSE'
]);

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
status: document.getElementById('status-text'),
footer: document.getElementById('footer-text'),
mainPanel: document.getElementById('main-panel')
},
well: null,
config: normalizeStart({}),
_lastReport: 0,
_reportTimer: null,

init() {
this.well = createChatWell(document.getElementById('chat-well'), {
title: START_DEFAULTS.chatTitle,
visible: START_DEFAULTS.showChatPanel
});
this.applyConfig({});
window.addEventListener('pagehide', () => this.well.destroy());
console.log(`[StartScreen] v4 запущен (${SOURCE}): приветствие без отсчёта + общий колодец чата`);
},

applyConfig(raw) {
const c = normalizeStart(raw);
this.config = c;
const root = document.documentElement;
root.style.setProperty('--accent-pink', c.accentPink);
root.style.setProperty('--accent-green', c.accentGreen);
this.put(this.els.line1, c.text1);
this.put(this.els.line2, c.text2);
this.put(this.els.line3, c.text3);
this.put(this.els.status, c.statusText);
this.put(this.els.footer, c.footerText);
this.well.update({ title: c.chatTitle, visible: c.showChatPanel });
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
WidgetCore.sendAction('STARTSCREEN_STATE', {
source: SOURCE,
kind: 'start',
text1: c.text1, text2: c.text2, text3: c.text3,
statusText: c.statusText, footerText: c.footerText,
chatTitle: c.chatTitle,
showChatPanel: c.showChatPanel,
accentPink: c.accentPink, accentGreen: c.accentGreen,
master: WidgetCore.isMaster,
ts: now
});
this.debug();
},

debug() {
if (!DEBUG) return;
Dbg.set(`приветствие="${this.config.text1} ${this.config.text2} ${this.config.text3}" chat=${this.config.showChatPanel} master=${WidgetCore.isMaster} ws=${WidgetCore.ws ? WidgetCore.ws.readyState : 'null'}`);
},

scoped(payload) {
const target = String((payload && payload.target) || 'all').toLowerCase();
return target === 'all' || target === SOURCE;
},

handleAction(action, payload = {}) {
if (RETIRED_ACTIONS.has(action)) return;
if (action === 'STARTSCREEN_REQUEST_STATE') { this.report(true); return; }
if (action === 'STARTSCREEN_TEST') { if (this.scoped(payload)) this.replay(); }
},

handleChat(cmd, args) {
if (!WidgetCore.isMaster) return;
const conf = { ...(WidgetCore.globalConfig?.widgets?.startscreen || {}) };
const text = (args || []).join(' ').trim();
let changed = false;
if (cmd === '!st1' && text) { conf.text1 = text; changed = true; }
else if (cmd === '!st2' && text) { conf.text2 = text; changed = true; }
else if (cmd === '!st3' && text) { conf.text3 = text; changed = true; }
else if (cmd === '!sc1' || cmd === '!sc2') {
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

if (!AppStart.els.line1) {
console.error('[StartScreen] В DOM нет #line1 — проверь widgets/startscreen/index.html');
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
}