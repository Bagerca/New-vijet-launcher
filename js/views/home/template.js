// ФАЙЛ: js/views/home/template.js
/* ФАЙЛ: js/views/home/template.js — v1
* ЧИСТАЯ РАЗМЕТКА «ЦЕНТРА УПРАВЛЕНИЯ»: аварийная полоса, статус-тайлы,
* центр обновлений, сцены OBS, режимы сцен, журнал.
*
* Вынесено из homeView.js v8.1 без изменения разметки и текстов.
* ЕДИНСТВЕННОЕ ОТЛИЧИЕ: arm-состояние приходит параметром `ui`
* ({ rollbackArmed, clearArmed, modeArmed }), а не читается из HomeView.
*/
import { LOG_FILTERS } from './constants.js';
import {
esc, ic, cleanVer, packOf, compositeOf, pct, fmtTime, plural,
alertModel, alertClass, logCounts, resolveLogFilter
} from './model.js';
/* ------------------------------------------------------------- аватарии */
export function renderAlert(state) {
const m = alertModel(state);
return `
<div class="${alertClass(m)}" id="hv-alert" role="status" aria-live="polite">
<span class="hv-alert-ic">${ic('alertTriangle')}</span>
<span class="hv-alert-text">${esc(m.text)}</span>
</div>`;
}
function statusTile(o) {
return `
<div class="hv-tile is-${o.tone}">
<span class="hv-tile-ic">${ic(o.icon)}</span>
<span class="hv-tile-body">
<span class="hv-tile-label">${esc(o.label)}</span>
<span class="hv-tile-value">${esc(o.value)}</span>
<span class="hv-tile-sub">${esc(o.sub)}</span>
</span>
<span class="hv-tile-dot ${o.pulse ? 'is-pulse' : ''}"></span>
</div>`;
}
export function statusTilesHtml(state) {
const p = packOf(state);
const obsOn = state.obsStatus === 'connected';
const srvOn = Boolean(state.serverOnline);
const channel = String(state.config.twitchChannel || '').trim() || 'Не указан';
const packVer = p.installedVersion ? `v${cleanVer(p.installedVersion)}` : 'встроенный';
return `
${statusTile({ icon: 'obs', label: 'OBS Studio', value: obsOn ? 'Подключен' : 'Оффлайн', sub: 'WebSocket · 4455', tone: obsOn ? 'ok' : 'bad', pulse: obsOn })}
${statusTile({ icon: 'monitor', label: 'Сервер лаунчера', value: srvOn ? 'Онлайн' : 'Оффлайн', sub: 'HTTP/WS · 42069', tone: srvOn ? 'ok' : 'bad', pulse: srvOn })}
${statusTile({ icon: 'twitch', label: 'Канал Twitch', value: channel, sub: 'чат · команды · смайлы', tone: 'info', pulse: false })}
${statusTile({ icon: 'layers', label: 'Пак сцен', value: packVer, sub: `ядро v${cleanVer(state.updateInfo.currentVersion) || '1.0.0'}`, tone: 'info', pulse: false })}`;
}
export function renderStatusStrip(state) {
return `<div class="hv-tiles hv-anim" id="hv-tiles">${statusTilesHtml(state)}</div>`;
}
/* --------------------------------------------------------- обновления */
function progressHtml(percent, text) {
const p = pct(percent);
return `
<div class="hv-progress"><div class="hv-progress-fill" style="width:${p}%"></div></div>
<div class="hv-progress-meta"><span>${esc(text || 'Установка…')}</span><span>${p}%</span></div>`;
}
function renderCoreRow(state) {
const u = state.updateInfo || {};
const env = Boolean(state.isElectronEnv);
const cur = cleanVer(u.currentVersion) || '1.0.0';
const latest = cleanVer(u.latestVersion) || cur;
const hasUp = Boolean(u.hasUpdate);
const checking = Boolean(u.isChecking);
const updating = Boolean(u.isUpdating);
let sub;
if (!env) sub = 'Обновления ядра доступны в лаунчере (Electron).';
else if (updating) sub = u.statusText || 'Установка обновления…';
else if (checking) sub = 'Ищем новые версии на GitHub…';
else if (hasUp) sub = 'Полное обновление лаунчера. Может потребоваться перезапуск.';
else sub = 'Установлена актуальная версия ядра.';
let badge;
if (updating) badge = '<span class="hv-badge is-busy"><span class="hv-badge-dot"></span>Установка</span>';
else if (hasUp) badge = '<span class="hv-badge is-new"><span class="hv-badge-dot"></span>Доступно</span>';
else if (checking) badge = '<span class="hv-badge is-check"><span class="hv-badge-dot"></span>Проверка</span>';
else badge = '<span class="hv-badge is-ok"><span class="hv-badge-dot"></span>Актуально</span>';
const action = hasUp ? `
<button class="hv-btn is-accent" data-hv-act="apply-core" ${updating || !env ? 'disabled' : ''}>
<span class="hv-btn-ic ${updating ? 'is-spin' : ''}">${ic('download')}</span><span>${updating ? 'Установка…' : 'Обновить'}</span>
</button>` : '';
return `
<div class="hv-upd ${hasUp ? 'is-available' : ''}">
<span class="hv-upd-ic">${ic('box')}</span>
<div class="hv-upd-main">
<div class="hv-upd-head">
<span class="hv-upd-name">Ядро лаунчера</span>
<span class="hv-ver-chip">v${esc(cur)}</span>
${hasUp ? `<span class="hv-ver-arrow">→</span><span class="hv-ver-chip is-new">v${esc(latest)}</span>` : ''}
</div>
<div class="hv-upd-sub">${esc(sub)}</div>
${hasUp && u.releaseNotes ? `<div class="hv-notes"><span class="hv-notes-label">Что нового</span><p>${esc(u.releaseNotes)}</p></div>` : ''}
${updating ? progressHtml(u.progressPercent, u.statusText) : ''}
</div>
<div class="hv-upd-side">${badge}${action}</div>
</div>`;
}
function renderPackRow(state, ui) {
const p = packOf(state);
const env = Boolean(state.isElectronEnv);
const supported = p.supported !== false && env;
const cur = p.installedVersion ? `v${cleanVer(p.installedVersion)}` : `встроенный v${cleanVer(p.baselineVersion) || '1.0.0'}`;
const latest = cleanVer(p.latestVersion);
const hasUp = Boolean(p.hasUpdate);
const checking = Boolean(p.isChecking);
const applying = Boolean(p.isApplying);
const armed = Boolean(ui && ui.rollbackArmed);
let sub;
if (!supported) sub = 'Обновление сцен доступно в лаунчере (Electron).';
else if (applying) sub = p.statusText || 'Установка пака сцен…';
else if (checking) sub = 'Ищем пак-релизы (pack-vX.Y.Z) на GitHub…';
else if (hasUp) sub = 'Обновление сцен на живом стриме — без перезапуска лаунчера и OBS.';
else sub = 'Сцены и виджеты обновляются отдельно от ядра лаунчера.';
let badge;
if (applying) badge = '<span class="hv-badge is-busy"><span class="hv-badge-dot"></span>Установка</span>';
else if (hasUp) badge = '<span class="hv-badge is-new"><span class="hv-badge-dot"></span>Доступно</span>';
else if (checking) badge = '<span class="hv-badge is-check"><span class="hv-badge-dot"></span>Проверка</span>';
else badge = '<span class="hv-badge is-ok"><span class="hv-badge-dot"></span>Актуально</span>';
const action = hasUp ? `
<button class="hv-btn is-accent" data-hv-act="apply-pack" ${applying || !supported ? 'disabled' : ''}>
<span class="hv-btn-ic ${applying ? 'is-spin' : ''}">${ic('download')}</span><span>${applying ? 'Установка…' : 'Обновить'}</span>
</button>` : '';
const rollback = p.canRollback ? `
<button class="hv-icon-btn ${armed ? 'is-armed' : ''}" data-hv-act="rollback" title="${armed ? 'Подтвердите откат' : `Откатить к v${cleanVer(p.previousVersion)}`}" ${applying || !supported ? 'disabled' : ''}>${armed ? ic('check') : ic('history')}</button>` : '';
return `
<div class="hv-upd ${hasUp ? 'is-available' : ''}">
<span class="hv-upd-ic">${ic('layers')}</span>
<div class="hv-upd-main">
<div class="hv-upd-head">
<span class="hv-upd-name">Пак сцен</span>
<span class="hv-ver-chip">${esc(cur)}</span>
${hasUp && latest ? `<span class="hv-ver-arrow">→</span><span class="hv-ver-chip is-new">v${esc(latest)}</span>` : ''}
</div>
<div class="hv-upd-sub">${esc(sub)}</div>
${hasUp && p.releaseNotes ? `<div class="hv-notes"><span class="hv-notes-label">Что нового</span><p>${esc(p.releaseNotes)}</p></div>` : ''}
${applying ? progressHtml(p.progressPercent, p.statusText) : ''}
</div>
<div class="hv-upd-side">${badge}${action}${rollback}</div>
</div>`;
}
export function updatesInnerHtml(state, ui) {
const u = state.updateInfo || {}; const p = packOf(state);
const env = Boolean(state.isElectronEnv);
const checking = Boolean(u.isChecking) || Boolean(p.isChecking);
const busy = checking || Boolean(u.isUpdating) || Boolean(p.isApplying);
return `
<header class="hv-card-head">
<div>
<h3 class="hv-card-title">${ic('sync')} Обновления</h3>
<span class="hv-card-sub">Ядро и пак сцен — одна проверка, два независимых канала</span>
</div>
<button class="hv-btn is-ghost" data-hv-act="check-all" ${busy || !env ? 'disabled' : ''}>
<span class="hv-btn-ic ${checking ? 'is-spin' : ''}">${ic('sync')}</span><span>${checking ? 'Проверка…' : 'Проверить обновления'}</span>
</button>
</header>
${renderCoreRow(state)}
${renderPackRow(state, ui)}`;
}
export function renderUpdatesCard(state, ui) {
return `<section class="hv-card hv-anim" id="hv-updates" style="animation-delay:.05s">${updatesInnerHtml(state, ui)}</section>`;
}
/* -------------------------------------------------------------- сцены */
export function scenesInnerHtml(state) {
const p = packOf(state);
const env = Boolean(state.isElectronEnv);
const processing = Boolean(state.isProcessing);
const refreshing = Boolean(p.isRefreshing);
const canRefresh = Boolean(state.serverOnline) || env;
const last = p.lastRefresh;
return `
<header class="hv-card-head">
<div>
<h3 class="hv-card-title">${ic('obs')} Сцены OBS</h3>
<span class="hv-card-sub">Раскладка пака и горячая перезагрузка источников</span>
</div>
</header>
<div class="hv-scenes-grid">
<div class="hv-scene-tile">
<div class="hv-scene-top"><span class="hv-scene-ic">${ic('monitor')}</span><h4>Авто-настройка</h4></div>
<p>Создаёт 4 стрим-сцены, размещает виджеты и применяет раскладку пака. Эфир не переключается.</p>
<button class="hv-btn is-primary" data-hv-act="setup" ${processing || !env ? 'disabled' : ''}>
<span class="hv-btn-ic ${processing ? 'is-spin' : ''}">${ic('power')}</span><span>${processing ? 'Настройка…' : 'Запустить'}</span>
</button>
</div>
<div class="hv-scene-tile">
<div class="hv-scene-top"><span class="hv-scene-ic">${ic('sync')}</span><h4>Горячий рефреш</h4></div>
<p>Перезагружает источники без перезапуска. Плеер пропускается — музыка не прервётся. Команда: <code>!refresh</code></p>
<button class="hv-btn is-ghost" data-hv-act="refresh" ${refreshing || !canRefresh ? 'disabled' : ''}>
<span class="hv-btn-ic ${refreshing ? 'is-spin' : ''}">${ic('sync')}</span><span>${refreshing ? 'Перезагрузка…' : 'Перезагрузить'}</span>
</button>
</div>
</div>
${last && last.message ? `
<div class="hv-last ${last.ok ? 'is-ok' : 'is-warn'}">${last.ok ? ic('check') : ic('alertTriangle')}<span>${esc(last.message)}</span><span class="hv-last-time">${fmtTime(last.ts)}</span></div>` : ''}`;
}
export function renderScenesCard(state) {
return `<section class="hv-card hv-anim" id="hv-scenes" style="animation-delay:.1s">${scenesInnerHtml(state)}</section>`;
}
/* -------------------------------------------------------- режимы сцен */
function modeTile(o) {
return `
<div class="hv-mode-tile ${o.tone} ${o.active ? 'is-active' : ''}">
<span class="hv-mode-ic">${ic(o.icon)}</span>
<span class="hv-mode-body">
<span class="hv-mode-name">${esc(o.title)}</span>
<span class="hv-mode-desc">${esc(o.desc)}</span>
</span>
<span class="hv-mode-flag">${o.active ? 'СЕЙЧАС' : ''}</span>
</div>`;
}
function modeStat(value, name) {
return `
<span class="hv-mode-stat">
<span class="hv-mode-stat-val">${esc(value)}</span>
<span class="hv-mode-stat-name">${esc(name)}</span>
</span>`;
}
function modeButton(o, ui) {
const armed = (ui && ui.modeArmed) === o.act;
const busy = Boolean(o.working && o.workingAction === o.act);
const text = busy ? o.busyLabel : (armed ? o.armedLabel : o.label);
const icon = busy ? 'sync' : (armed ? 'check' : o.icon);
return `
<button class="hv-btn ${o.cls} ${armed ? 'is-armed' : ''}" data-hv-act="${o.act}" ${o.disabled ? 'disabled' : ''} title="${esc(o.title || o.label)}">
<span class="hv-btn-ic ${busy ? 'is-spin' : ''}">${ic(icon)}</span><span>${esc(text)}</span>
</button>`;
}
export function compositeInnerHtml(state, ui) {
const c = compositeOf(state);
const env = Boolean(state.isElectronEnv);
const supported = env && c.supported !== false;
const layers = c.mode === 'layers';
const working = Boolean(c.isWorking || c.busy);
const scenes = Array.isArray(c.scenes) ? c.scenes : [];
const activeScenes = scenes.filter(s => Number(s.layers) > 0);
const last = c.lastResult;
const badge = !supported
? '<span class="hv-badge">ТОЛЬКО В ЛАУНЧЕРЕ</span>'
: layers
? '<span class="hv-badge is-ok"><span class="hv-badge-dot"></span>СЛОИ</span>'
: '<span class="hv-badge is-check"><span class="hv-badge-dot"></span>РАЗДЕЛЬНО</span>';
const head = `
<header class="hv-card-head">
<div>
<h3 class="hv-card-title">${ic('layers')} Режим сцен</h3>
<span class="hv-card-sub">Сборка виджетов в слои по вашей живой раскладке — и обратно, без потерь</span>
</div>
<div class="hv-log-tools">
${badge}
<button class="hv-icon-btn" data-hv-act="mode-refresh" title="Обновить статус режимов" ${!supported ? 'disabled' : ''}>${ic('sync')}</button>
</div>
</header>`;
if (!supported) {
return `${head}
<div class="hv-mode-empty">
${ic('layers')}
<div class="hv-mode-empty-title">Режимы сцен доступны в лаунчере</div>
<div class="hv-mode-empty-sub">В браузере нет доступа к OBS WebSocket. Откройте лаунчер через <code>npm start</code> — карточка появится здесь.</div>
</div>`;
}
const tiles = `
<div class="hv-mode-grid">
${modeTile({ icon: 'monitor', tone: 'is-free', active: !layers, title: 'Раздельно', desc: 'Каждый виджет — отдельный источник OBS. Двигайте мышью что угодно.' })}
${modeTile({ icon: 'box', tone: 'is-packed', active: layers, title: 'Слои', desc: 'Виджеты склеены в страницы. Меньше процессов, меньше памяти.' })}
</div>`;
const stats = `
<div class="hv-mode-stats">
${modeStat(layers ? String(c.layerCount || 0) : '—', 'слоёв в OBS')}
${modeStat(layers ? String(c.widgetCount || 0) : '—', 'виджетов внутри')}
${modeStat(activeScenes.length ? String(activeScenes.length) : '—', 'сцен затронуто')}
${modeStat(c.updatedAt ? fmtTime(c.updatedAt) : '—', 'последняя сборка')}
</div>`;
const chips = activeScenes.length ? `
<div class="hv-mode-chips">
${activeScenes.map(s => {
const n = Number(s.layers) || 0;
return `<span class="hv-mode-chip"><em>${esc(s.short || s.name)}</em>${n} ${plural(n, 'слой', 'слоя', 'слоёв')} · ${Number(s.widgets) || 0} видж.</span>`;
}).join('')}
</div>` : '';
const busyLine = working ? `
<div class="hv-mode-busy"><span class="hv-mode-busy-dot"></span><span>${esc(
c.workingAction === 'disassemble' ? 'Разбираю слои и возвращаю отдельные источники…'
: c.workingAction === 'rebake' ? 'Пересобираю слои по текущей раскладке…'
: 'Операция со сценами выполняется…'
)}</span></div>` : '';
const buttons = layers
? `${modeButton({
act: 'mode-disassemble', cls: 'is-primary', icon: 'monitor',
label: 'Разобрать обратно', armedLabel: 'Подтвердите разборку', busyLabel: 'Разбираю…',
title: 'Вернуть все отдельные источники на их места',
working, workingAction: c.workingAction, disabled: working
}, ui)}
${modeButton({
act: 'mode-rebake', cls: 'is-ghost', icon: 'sync',
label: 'Пересобрать слои', armedLabel: 'Подтвердите пересборку', busyLabel: 'Пересобираю…',
title: 'Снять свежий снимок раскладки и собрать слои заново',
working, workingAction: c.workingAction, disabled: working
}, ui)}`
: modeButton({
act: 'mode-assemble', cls: 'is-primary', icon: 'layers',
label: 'Собрать в слои', armedLabel: 'Подтвердите сборку', busyLabel: 'Собираю…',
title: 'Запомнить текущие позиции из OBS и склеить виджеты в слои',
working, workingAction: c.workingAction, disabled: working
}, ui);
const note = layers
? 'Оригиналы скрыты, но не удалены — «Разобрать обратно» вернёт их на те же места. Звук плеера и счётчика смертей идёт в общий канал микшера OBS; громкость регулируется в дашбордах виджетов.'
: 'Слои собираются из живой раскладки OBS: как вы расставили виджеты — так и останется на стриме. Ничего не удаляется, переключение обратимо.';
const lastStrip = last && last.message ? `
<div class="hv-last ${last.ok ? 'is-ok' : 'is-warn'}">${last.ok ? ic('check') : ic('alertTriangle')}<span>${esc(last.message)}</span><span class="hv-last-time">${fmtTime(last.ts)}</span></div>` : '';
return `${head}${tiles}${stats}${chips}${busyLine}
<div class="hv-mode-actions">${buttons}</div>
<p class="hv-mode-note">${esc(note)}</p>
${lastStrip}`;
}
export function renderCompositeCard(state, ui) {
return `<section class="hv-card hv-anim" id="hv-composite" style="animation-delay:.12s">${compositeInnerHtml(state, ui)}</section>`;
}
/* ------------------------------------------------------------- журнал */
export function logEntryHtml(log, filter) {
const hidden = filter !== 'all' && log.type !== filter;
return `
<div class="hv-log ${log.type} ${hidden ? 'is-hidden' : ''}" data-type="${log.type}">
<span class="hv-log-time">${esc(log.time)}</span>
<span class="hv-log-msg">${esc(log.message)}</span>
</div>`;
}
export function logEmptyHtml(text) {
return `<div class="hv-log-empty" id="hv-log-empty">${ic('terminal')}<span>${esc(text)}</span></div>`;
}
export function renderLogCard(state, filter, ui) {
const counts = logCounts(state.logs);
const armed = Boolean(ui && ui.clearArmed);
const pills = LOG_FILTERS.map(f => `
<a class="hv-pill ${filter === f.id ? 'is-active' : ''}" data-hv-filter="${f.id}" href="#/home${f.id === 'all' ? '' : `?logFilter=${f.id}`}">${f.label}<em>${counts[f.id]}</em></a>`).join('');
const entries = state.logs.map(l => logEntryHtml(l, filter)).join('');
return `
<section class="hv-card hv-anim" style="animation-delay:.18s">
<header class="hv-card-head">
<h3 class="hv-card-title">${ic('terminal')} Журнал событий</h3>
<div class="hv-log-tools">
<nav class="hv-filter" id="hv-filter" aria-label="Фильтр журнала">${pills}</nav>
<button class="hv-icon-btn is-danger ${armed ? 'is-armed' : ''}" data-hv-act="clear-logs" id="hv-clear" title="${armed ? 'Подтвердите очистку' : 'Очистить журнал'}">${armed ? ic('check') : ic('trash')}</button>
</div>
</header>
<div class="hv-terminal" id="hv-terminal">
${state.logs.length === 0 ? logEmptyHtml('Система готова. Ожидание действий…') : ''}
${entries}
</div>
</section>`;
}
/* ---------------------------------------------------------- вся страница */
export function renderHome(state, params, ui) {
const filter = resolveLogFilter(params, state);
return `
<div class="hv-root" id="hv-root">
<h1 class="sr-only">Центр управления</h1>
${renderAlert(state)}
${renderStatusStrip(state)}
${renderUpdatesCard(state, ui)}
${renderScenesCard(state)}
${renderCompositeCard(state, ui)}
${renderLogCard(state, filter, ui)}
</div>`;
}