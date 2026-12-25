// ФАЙЛ: widgets/shared/sceneDashboard/status.js
/* ФАЙЛ: widgets/shared/sceneDashboard/status.js — v2
* ДИАГНОСТИКА, РЕЕСТР OBS, БАДЖИ И ПОЛОСА «СЕЙЧАС».
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v1:
*   Обратный отсчёт удалён: убраны liveRemaining() и вся ветка часов
*   (badge «ДО СТАРТА», hud-время, строка телеметрии «Осталось»).
*   Экран начала теперь показывает свой бейдж статуса и подпись —
*   то, что реально нарисовано на карточке.
*/
import { KINDS } from './constants.js';
import { LIVE_TTL, esc, setText } from '../sceneScreens.js';

/** Живой сигнал: OBS важнее превью. */
export function pickLive(ctx) {
if (!ctx) return null;
const now = Date.now();
const { obs, preview } = ctx.live;
if (obs && now - obs.ts < LIVE_TTL) return obs;
if (preview && now - preview.ts < LIVE_TTL) return preview;
return null;
}

export function obsFresh(ctx) { return Boolean(ctx && ctx.live.obs && Date.now() - ctx.live.obs.ts < LIVE_TTL); }
export function obsWidgets(ctx) { return ctx ? ctx.roster.filter(w => w.source === 'obs') : []; }
export function hasObs(ctx, K) { return obsWidgets(ctx).some(w => w.widget === K.id); }
export function inGrace(ctx) { return Boolean(ctx && Date.now() < ctx.busyUntil); }

export function setBadge(id, cls, text) {
const el = document.getElementById(id);
if (!el) return;
el.className = `sc-badge ${cls}`;
el.innerHTML = `<span class="sc-badge-dot"></span>${text}`;
}

export function renderRoster(ctx, state, K) {
const el = document.getElementById('sc-roster');
if (!el || !ctx) return;
const obs = obsWidgets(ctx);
const sig = `${state.serverOnline}|${obs.map(w => w.widget + (w.master ? '*' : '')).join(',')}`;
if (sig === ctx._rosterSig) return;
ctx._rosterSig = sig;
if (!obs.length) {
const text = !state.serverOnline ? 'Нет связи с сервером лаунчера.' : (inGrace(ctx) ? 'Перезапускаю источник…' : 'Получаю список виджетов из OBS…');
el.innerHTML = `<span class="sc-roster-empty">${esc(text)}</span>`;
return;
}
const html = obs.map(w => `<span class="sc-roster-chip ${w.widget === K.id ? 'is-self' : ''}">${esc(w.widget)}${w.master ? '<em>master</em>' : ''}</span>`).join('');
el.innerHTML = `<span class="sc-roster-label">В OBS сейчас:</span>${html}`;
}

export function renderDiag(ctx, state, K) {
const el = document.getElementById('sc-diag');
if (!el || !ctx) return;
const online = state.serverOnline;
const fresh = obsFresh(ctx);
const listed = hasObs(ctx, K);
const total = obsWidgets(ctx).length;
let text, level = 'ok';
if (!online) { text = 'Сервер лаунчера недоступен. Запустите лаунчер через npm start.'; level = 'error'; }
else if (fresh) { text = 'OBS-экран на связи. Это фон сцены: чат, плеер и алерты лежат поверх. Направляющие показывают границы слоёв.'; }
else if (inGrace(ctx)) { text = 'Перезапускаю источник в OBS. Первый пакет состояния придёт в течение 5 секунд.'; }
else if (listed) { text = `Источник ${K.id} в OBS подключён, ждём первый пакет состояния. Если статус не меняется — «Перезагрузить».`; level = 'warn'; }
else if (total === 0) { text = 'Реестр виджетов ещё не получен. Откройте OBS со сценами пака или «Авто-настройка OBS» на Дашборде.'; level = 'warn'; }
else { text = `В OBS живут ${total} виджетов, но «${K.id}» среди них нет. Нажмите «Починить источник».`; level = 'error'; }
if (el.textContent !== text) el.textContent = text;
el.classList.toggle('is-error', level === 'error');
el.classList.toggle('is-warn', level === 'warn');
}

export function renderStatus(ctx, state, live, kind) {
const K = KINDS[kind] || KINDS.start;
const c = K.normalize(K.confOf(state));
const online = Boolean(state.serverOnline);

setBadge('sc-badge-server', online ? 'sc-badge-live' : 'sc-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
setBadge('sc-badge-state', 'sc-badge-live', 'НА ЭКРАНЕ');
setBadge('sc-badge-source',
live ? (live.source === 'obs' ? 'sc-badge-live' : 'sc-badge-info') : 'sc-badge-off',
live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

let nowTitle = 'Ожидание виджета';
let nowMeta = 'Откройте OBS или дождитесь сигнала превью';
let nowExtra = '—';
let hudExtra = '—';
let telStatus = 'нет сигнала';
let telExtra = '—';

if (kind === 'start') {
const status = (live && live.statusText) || c.statusText;
const footer = (live && live.footerText) || c.footerText;
nowTitle = `${c.text1} ${c.text2} ${c.text3}`.trim();
nowMeta = footer || 'Подпись не задана';
nowExtra = 'СТАРТ';
hudExtra = 'ПРИВЕТСТВИЕ';
telStatus = 'экран ожидания';
telExtra = status || '—';
setBadge('sc-badge-extra', 'sc-badge-info', status || 'ОЖИДАНИЕ');
} else {
hudExtra = `${c.titleSize}px`;
nowTitle = c.title.replace(/\n/g, ' ');
nowMeta = c.subtitle.replace(/\n/g, ' ');
nowExtra = 'ФИНАЛ';
telStatus = 'финальный экран';
telExtra = `${c.titleSize}px`;
setBadge('sc-badge-extra', 'sc-badge-info', `ЗАГОЛОВОК ${c.titleSize}px`);
}

setText('sc-now-title', nowTitle || '—');
setText('sc-now-meta', nowMeta || '—');
setText('sc-now-extra', nowExtra);
setText('sc-hud-extra', hudExtra);
setText('sc-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
setText('sc-tel-status', telStatus);
setText('sc-tel-extra', telExtra);
setText('sc-tel-chat', (live ? live.showChatPanel : c.showChatPanel) ? 'показан' : 'скрыт');
setText('sc-tel-source', live ? (live.source === 'obs' ? 'OBS Studio' : 'Превью лаунчера') : '—');
setText('sc-tel-updated', live ? `${Math.max(0, Math.round((Date.now() - live.ts) / 1000))} с назад` : '—');

const now = document.getElementById('sc-now');
if (now) now.style.setProperty('--now-accent', c.accentPink);

['sc-obs-refresh', 'sc-obs-fix'].forEach(id => {
const b = document.getElementById(id);
if (b && !b.classList.contains('is-spin')) b.disabled = !online;
});
const fix = document.getElementById('sc-obs-fix');
if (fix) fix.classList.toggle('sc-btn-primary', !obsFresh(ctx) && !inGrace(ctx));
}