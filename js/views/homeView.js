/* ФАЙЛ: js/views/homeView.js — v8 (+ карточка «Режим сцен»: Раздельно ↔ Слои, неразрушающее переключение) */
import { store, PACK_DEFAULTS, COMPOSITE_DEFAULTS } from '../store.js';
import { icons } from '../utils/icons.js';

const LOG_FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'info', label: 'Инфо' },
  { id: 'success', label: 'Успех' },
  { id: 'warn', label: 'Внимание' },
  { id: 'error', label: 'Ошибки' }
];
const ARM_MS = 3000;

function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function ic(n) { return typeof icons[n] === 'function' ? icons[n]() : ''; }
function cleanVer(v) { return v ? String(v).replace(/^(?:pack-)?v+/i, '') : ''; }
function packOf(state) { return { ...PACK_DEFAULTS, ...(state.packInfo || {}) }; }
function compositeOf(state) { return { ...COMPOSITE_DEFAULTS, ...(state.compositeInfo || {}) }; }
function pct(v) { return Math.max(0, Math.min(100, Number(v) || 0)); }
function fmtTime(ts) { try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return ''; } }
function api() { return window.obsAPI || null; }
function has(n) { const a = api(); return Boolean(a && typeof a[n] === 'function'); }

function plural(n, one, few, many) {
  const v = Math.abs(Number(n) || 0) % 100;
  const d = v % 10;
  if (v > 10 && v < 20) return many;
  if (d > 1 && d < 5) return few;
  if (d === 1) return one;
  return many;
}

/** Сводка здоровья системы. В норме молчим — тайлы ниже уже всё показывают. */
function healthOf(state) {
  if (!state.serverOnline) return { tone: 'bad', text: 'Сервер оффлайн — команды не доставляются' };
  if (state.obsStatus !== 'connected') return { tone: 'warn', text: 'OBS не подключён — сцены не управляются' };
  return { tone: 'ok', text: 'Система готова' };
}

function alertModel(state) {
  const h = healthOf(state);
  return { tone: h.tone, text: h.text, hidden: h.tone === 'ok' };
}

function alertClass(m) {
  return `hv-alert is-${m.tone}${m.hidden ? ' is-hidden' : ''}`;
}

function statusSig(s) {
  const p = packOf(s);
  return [s.obsStatus, s.serverOnline, s.config.twitchChannel, p.installedVersion, cleanVer(s.updateInfo.currentVersion)].join('|');
}

function updatesSig(s) {
  const u = s.updateInfo || {}; const p = packOf(s);
  return JSON.stringify([
    u.hasUpdate, u.isChecking, u.isUpdating, u.progressPercent, u.statusText, u.currentVersion, u.latestVersion, u.releaseNotes,
    p.hasUpdate, p.isChecking, p.isApplying, p.progressPercent, p.statusText, p.installedVersion, p.latestVersion, p.releaseNotes, p.canRollback, p.previousVersion, p.supported,
    s.isElectronEnv, HomeView._rollbackArmed
  ]);
}

function scenesSig(s) {
  const p = packOf(s);
  return [s.isProcessing, s.isElectronEnv, s.serverOnline, p.isRefreshing, JSON.stringify(p.lastRefresh)].join('|');
}

function compositeSig(s) {
  const c = compositeOf(s);
  return JSON.stringify([
    s.isElectronEnv, c.supported, c.mode, c.busy, c.isWorking, c.workingAction,
    c.layerCount, c.widgetCount, c.updatedAt, c.exists,
    (c.scenes || []).map(x => [x.short, x.layers, x.widgets]),
    c.lastResult && c.lastResult.ts, c.lastResult && c.lastResult.message,
    HomeView._modeArmed
  ]);
}

function renderAlert(state) {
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

function statusTilesHtml(state) {
  const p = packOf(state);
  const obsOn = state.obsStatus === 'connected';
  const srvOn = Boolean(state.serverOnline);
  const channel = String(state.config.twitchChannel || '').trim() || 'Не указан';
  const packVer = p.installedVersion ? `v${cleanVer(p.installedVersion)}` : 'встроенный';
  return `
${statusTile({ icon: 'obs', label: 'OBS Studio', value: obsOn ? 'Подключен' : 'Оффлайн', sub: 'WebSocket · 4455', tone: obsOn ? 'ok' : 'bad', pulse: obsOn })}
${statusTile({ icon: 'monitor', label: 'Сервер лаунчера', value: srvOn ? 'Онлайн' : 'Оффлайн', sub: 'HTTP/WS · 42069', tone: srvOn ? 'ok' : 'bad', pulse: srvOn })}
${statusTile({ icon: 'twitch', label: 'Канал Twitch', value: channel, sub: 'чат · алерты · команды', tone: 'info', pulse: false })}
${statusTile({ icon: 'layers', label: 'Пак сцен', value: packVer, sub: `ядро v${cleanVer(state.updateInfo.currentVersion) || '1.0.0'}`, tone: 'info', pulse: false })}`;
}

function renderStatusStrip(state) {
  return `<div class="hv-tiles hv-anim" id="hv-tiles">${statusTilesHtml(state)}</div>`;
}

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

function renderPackRow(state) {
  const p = packOf(state);
  const env = Boolean(state.isElectronEnv);
  const supported = p.supported !== false && env;
  const cur = p.installedVersion ? `v${cleanVer(p.installedVersion)}` : `встроенный v${cleanVer(p.baselineVersion) || '1.0.0'}`;
  const latest = cleanVer(p.latestVersion);
  const hasUp = Boolean(p.hasUpdate);
  const checking = Boolean(p.isChecking);
  const applying = Boolean(p.isApplying);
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
<button class="hv-icon-btn ${HomeView._rollbackArmed ? 'is-armed' : ''}" data-hv-act="rollback" title="${HomeView._rollbackArmed ? 'Подтвердите откат' : `Откатить к v${cleanVer(p.previousVersion)}`}" ${applying || !supported ? 'disabled' : ''}>${HomeView._rollbackArmed ? ic('check') : ic('history')}</button>` : '';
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

function updatesInnerHtml(state) {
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
${renderPackRow(state)}`;
}

function renderUpdatesCard(state) {
  return `<section class="hv-card hv-anim" id="hv-updates" style="animation-delay:.05s">${updatesInnerHtml(state)}</section>`;
}

function scenesInnerHtml(state) {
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

function renderScenesCard(state) {
  return `<section class="hv-card hv-anim" id="hv-scenes" style="animation-delay:.1s">${scenesInnerHtml(state)}</section>`;
}

/* ------------------------------------------------------------------ */
/* РЕЖИМ СЦЕН: «Раздельно» ↔ «Слои»                                     */
/* ------------------------------------------------------------------ */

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

function modeButton(o) {
  const armed = HomeView._modeArmed === o.act;
  const busy = Boolean(o.working && o.workingAction === o.act);
  const text = busy ? o.busyLabel : (armed ? o.armedLabel : o.label);
  const icon = busy ? 'sync' : (armed ? 'check' : o.icon);
  return `
<button class="hv-btn ${o.cls} ${armed ? 'is-armed' : ''}" data-hv-act="${o.act}" ${o.disabled ? 'disabled' : ''} title="${esc(o.title || o.label)}">
<span class="hv-btn-ic ${busy ? 'is-spin' : ''}">${ic(icon)}</span><span>${esc(text)}</span>
</button>`;
}

function compositeInnerHtml(state) {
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
      })}
${modeButton({
        act: 'mode-rebake', cls: 'is-ghost', icon: 'sync',
        label: 'Пересобрать слои', armedLabel: 'Подтвердите пересборку', busyLabel: 'Пересобираю…',
        title: 'Снять свежий снимок раскладки и собрать слои заново',
        working, workingAction: c.workingAction, disabled: working
      })}`
    : modeButton({
        act: 'mode-assemble', cls: 'is-primary', icon: 'layers',
        label: 'Собрать в слои', armedLabel: 'Подтвердите сборку', busyLabel: 'Собираю…',
        title: 'Запомнить текущие позиции из OBS и склеить виджеты в слои',
        working, workingAction: c.workingAction, disabled: working
      });

  const note = layers
    ? 'Оригиналы скрыты, но не удалены — «Разобрать обратно» вернёт их на те же места. Звук плеера, алертов и TTS идёт в общий канал микшера OBS; громкость регулируется в дашбордах виджетов.'
    : 'Слои собираются из живой раскладки OBS: как вы расставили виджеты — так и останется на стриме. Ничего не удаляется, переключение обратимо.';

  const lastStrip = last && last.message ? `
<div class="hv-last ${last.ok ? 'is-ok' : 'is-warn'}">${last.ok ? ic('check') : ic('alertTriangle')}<span>${esc(last.message)}</span><span class="hv-last-time">${fmtTime(last.ts)}</span></div>` : '';

  return `${head}${tiles}${stats}${chips}${busyLine}
<div class="hv-mode-actions">${buttons}</div>
<p class="hv-mode-note">${esc(note)}</p>
${lastStrip}`;
}

function renderCompositeCard(state) {
  return `<section class="hv-card hv-anim" id="hv-composite" style="animation-delay:.12s">${compositeInnerHtml(state)}</section>`;
}

/* ------------------------------------------------------------------ */

function logCounts(logs) {
  const c = { all: logs.length, info: 0, success: 0, warn: 0, error: 0 };
  logs.forEach(l => { if (c[l.type] !== undefined) c[l.type]++; });
  return c;
}

function logEntryHtml(log, filter) {
  const hidden = filter !== 'all' && log.type !== filter;
  return `
<div class="hv-log ${log.type} ${hidden ? 'is-hidden' : ''}" data-type="${log.type}">
<span class="hv-log-time">${esc(log.time)}</span>
<span class="hv-log-msg">${esc(log.message)}</span>
</div>`;
}

function renderLogCard(state, filter) {
  const counts = logCounts(state.logs);
  const pills = LOG_FILTERS.map(f => `
<a class="hv-pill ${filter === f.id ? 'is-active' : ''}" data-hv-filter="${f.id}" href="#/home${f.id === 'all' ? '' : `?logFilter=${f.id}`}">${f.label}<em>${counts[f.id]}</em></a>`).join('');
  const entries = state.logs.map(l => logEntryHtml(l, filter)).join('');
  return `
<section class="hv-card hv-anim" style="animation-delay:.18s">
<header class="hv-card-head">
<h3 class="hv-card-title">${ic('terminal')} Журнал событий</h3>
<div class="hv-log-tools">
<nav class="hv-filter" id="hv-filter" aria-label="Фильтр журнала">${pills}</nav>
<button class="hv-icon-btn is-danger ${HomeView._clearArmed ? 'is-armed' : ''}" data-hv-act="clear-logs" id="hv-clear" title="${HomeView._clearArmed ? 'Подтвердите очистку' : 'Очистить журнал'}">${HomeView._clearArmed ? ic('check') : ic('trash')}</button>
</div>
</header>
<div class="hv-terminal" id="hv-terminal">
${state.logs.length === 0 ? `<div class="hv-log-empty" id="hv-log-empty">${ic('terminal')}<span>Система готова. Ожидание действий…</span></div>` : ''}
${entries}
</div>
</section>`;
}

export const HomeView = {
  _unsub: null,
  _unsubActions: null,
  _click: null,
  _renderedLogs: 0,
  _watchdog: null,
  _rollbackArmed: false,
  _rollbackTimer: null,
  _clearArmed: false,
  _clearTimer: null,
  _modeArmed: null,
  _modeTimer: null,
  _compositeBridge: false,
  _sigStatus: '',
  _sigUpdates: '',
  _sigScenes: '',
  _sigComposite: '',
  _lastFilter: 'all',

  render: (state, params) => {
    const raw = params?.logFilter || state.logFilter || 'all';
    const filter = LOG_FILTERS.some(f => f.id === raw) ? raw : 'all';
    HomeView._lastFilter = filter;
    HomeView._renderedLogs = state.logs.length;
    HomeView._sigStatus = statusSig(state);
    HomeView._sigUpdates = updatesSig(state);
    HomeView._sigScenes = scenesSig(state);
    HomeView._sigComposite = compositeSig(state);
    return `
<div class="hv-root" id="hv-root">
<h1 class="sr-only">Центр управления</h1>
${renderAlert(state)}
${renderStatusStrip(state)}
${renderUpdatesCard(state)}
${renderScenesCard(state)}
${renderCompositeCard(state)}
${renderLogCard(state, filter)}
</div>`;
  },

  onParamsChange: (params, state) => {
    const raw = params?.logFilter || 'all';
    const filter = LOG_FILTERS.some(f => f.id === raw) ? raw : 'all';
    HomeView._applyFilter(filter);
    return true;
  },

  _applyFilter: (filter) => {
    HomeView._lastFilter = filter;
    if (store.getState().logFilter !== filter) store.setState({ logFilter: filter });
    const nav = document.getElementById('hv-filter');
    if (nav) nav.querySelectorAll('.hv-pill').forEach(p => p.classList.toggle('is-active', p.getAttribute('data-hv-filter') === filter));
    const term = document.getElementById('hv-terminal');
    if (term) {
      term.querySelectorAll('.hv-log').forEach(el => el.classList.toggle('is-hidden', filter !== 'all' && el.getAttribute('data-type') !== filter));
      term.scrollTop = term.scrollHeight;
    }
  },

  _syncAlert: (state) => {
    const el = document.getElementById('hv-alert');
    if (!el) return;
    const m = alertModel(state);
    const cls = alertClass(m);
    if (el.className !== cls) el.className = cls;
    const txt = el.querySelector('.hv-alert-text');
    if (txt && txt.textContent !== m.text) txt.textContent = m.text;
  },

  _disarmRollback: () => {
    HomeView._rollbackArmed = false;
    if (HomeView._rollbackTimer) { clearTimeout(HomeView._rollbackTimer); HomeView._rollbackTimer = null; }
  },

  _disarmClear: () => {
    HomeView._clearArmed = false;
    if (HomeView._clearTimer) { clearTimeout(HomeView._clearTimer); HomeView._clearTimer = null; }
    const btn = document.getElementById('hv-clear');
    if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = ic('trash'); btn.title = 'Очистить журнал'; }
  },

  _disarmMode: () => {
    HomeView._modeArmed = null;
    if (HomeView._modeTimer) { clearTimeout(HomeView._modeTimer); HomeView._modeTimer = null; }
  },

  _armMode: (action) => {
    HomeView._modeArmed = action;
    if (HomeView._modeTimer) clearTimeout(HomeView._modeTimer);
    HomeView._modeTimer = setTimeout(() => {
      HomeView._disarmMode();
      store.notify();
    }, ARM_MS);
    store.notify();
  },

  /** Один мост на всё приложение: preload не даёт unsubscribe, поэтому ставим строго однажды. */
  _installCompositeBridge: () => {
    if (HomeView._compositeBridge) return;
    if (!has('onCompositeStatus')) return;
    try {
      api().onCompositeStatus((status) => {
        try { store.setCompositeInfo({ ...(status || {}), supported: true }); }
        catch (e) { console.warn('[Home] Статус режимов не применён:', e); }
      });
      HomeView._compositeBridge = true;
      console.log('[Home] Мост статуса режимов сцен установлен');
    } catch (e) {
      console.warn('[Home] onCompositeStatus не подключился:', e);
    }
  },

  _loadComposite: async () => {
    if (!has('getCompositeStatus')) {
      store.setCompositeInfo({ supported: false });
      return;
    }
    try {
      const st = await api().getCompositeStatus();
      store.setCompositeInfo({ ...(st || {}), supported: true });
      console.log(`[Home] Режим сцен: ${(st && st.mode) || 'split'}, слоёв ${(st && st.layerCount) || 0}`);
    } catch (e) {
      console.warn('[Home] Статус режимов сцен недоступен:', e.message);
      store.setCompositeInfo({ supported: false, error: e.message });
    }
  },

  _runMode: async (action) => {
    const a = api();
    if (!a) return;
    const method = action === 'disassemble' ? 'disassembleLayers' : 'assembleLayers';
    if (typeof a[method] !== 'function') {
      store.addLog('Команда режимов сцен недоступна — обновите preload.js и main.js.', 'error');
      store.setCompositeInfo({ lastResult: { ok: false, message: 'preload.js без моста режимов сцен', ts: Date.now() } });
      return;
    }
    const before = compositeOf(store.getState());
    store.setCompositeInfo({ isWorking: true, workingAction: action, lastResult: null });
    try {
      const res = await a[method](store.getState().config.obsPath);
      const ok = Boolean(res && res.status === 'ok');
      const nothing = Boolean(res && res.status === 'nothing');
      store.setCompositeInfo({
        isWorking: false,
        workingAction: null,
        mode: (res && res.mode) || before.mode,
        lastResult: {
          ok,
          message: (res && res.message) || (ok ? 'Готово.' : 'Операция не выполнена.'),
          ts: Date.now()
        }
      });
      if (!ok && !nothing && res && res.message) {
        // Успех и прогресс уже пишет main.js через obs-log; здесь только немой сбой IPC.
        console.warn('[Home] Режим сцен:', res.message);
      }
    } catch (e) {
      store.setCompositeInfo({
        isWorking: false,
        workingAction: null,
        lastResult: { ok: false, message: e.message, ts: Date.now() }
      });
      store.addLog(`Сбой режима сцен: ${e.message}`, 'error');
    }
    await HomeView._loadComposite();
  },

  _modeClick: (action) => {
    const c = compositeOf(store.getState());
    if (c.isWorking || c.busy) return;
    if (HomeView._modeArmed !== action) {
      HomeView._armMode(action);
      return;
    }
    HomeView._disarmMode();
    HomeView._runMode(action);
  },

  _checkAll: async () => {
    const a = api();
    if (!a) return;
    store.setUpdateInfo({ isChecking: true });
    store.setPackInfo({ isChecking: true });
    store.addLog('Проверяю обновления ядра и пака сцен…', 'info');
    const jobs = [];
    if (typeof a.checkForUpdates === 'function') {
      jobs.push(a.checkForUpdates().then(info => {
        store.setUpdateInfo({ ...info, isChecking: false });
        if (info && info.hasUpdate) store.addLog(`Доступна новая версия ядра: v${cleanVer(info.latestVersion)}!`, 'success');
      }).catch(err => {
        store.setUpdateInfo({ isChecking: false });
        store.addLog(`Ошибка проверки ядра: ${err.message}`, 'error');
      }));
    } else { store.setUpdateInfo({ isChecking: false }); }
    if (typeof a.checkPackUpdate === 'function') {
      jobs.push(a.checkPackUpdate().then(info => {
        store.setPackInfo({ ...info, isChecking: false, supported: true });
        if (info && info.hasUpdate) store.addLog(`Доступен пак сцен v${cleanVer(info.latestVersion)}!`, 'success');
        else if (info && info.error) store.addLog(`Проверка пака: ${info.error}`, 'warn');
      }).catch(err => {
        store.setPackInfo({ isChecking: false, supported: false });
        store.addLog(`Ошибка проверки пака: ${err.message}`, 'error');
      }));
    } else { store.setPackInfo({ isChecking: false, supported: false }); }
    await Promise.allSettled(jobs);
  },

  _applyCore: async () => {
    const a = api();
    const u = store.getState().updateInfo;
    if (!a || typeof a.startUpdate !== 'function' || !u.downloadUrl) return;
    store.setUpdateInfo({ isUpdating: true, progressPercent: 5, statusText: 'Старт загрузки…' });
    store.addLog(`Запуск обновления ядра до v${cleanVer(u.latestVersion)}…`, 'info');
    try {
      const result = await a.startUpdate(u.downloadUrl);
      if (result && result.success) {
        store.addLog('Ядро лаунчера успешно обновлено!', 'success');
        store.setUpdateInfo({ hasUpdate: false, isUpdating: false, currentVersion: cleanVer(u.latestVersion) });
        if (typeof a.setup === 'function') await a.setup(store.getState().config.obsPath);
      } else {
        store.addLog(`Ошибка обновления: ${(result && result.error) || 'неизвестно'}`, 'error');
        store.setUpdateInfo({ isUpdating: false, statusText: 'Сбой' });
      }
    } catch (err) {
      store.addLog(`Критическая ошибка обновления: ${err.message}`, 'error');
      store.setUpdateInfo({ isUpdating: false });
    }
  },

  _applyPack: async () => {
    const a = api();
    const p = packOf(store.getState());
    if (!a || typeof a.applyPackUpdate !== 'function' || !p.downloadUrl) return;
    store.setPackInfo({ isApplying: true, progressPercent: 5, statusText: 'Старт загрузки пака…' });
    store.addLog(`Установка пака сцен v${cleanVer(p.latestVersion)}…`, 'info');
    try {
      const result = await a.applyPackUpdate({ downloadUrl: p.downloadUrl, tag: p.tag, version: p.latestVersion });
      if (result && result.success) {
        store.addLog(`Пак сцен v${result.version} активирован. Авто-перезагрузка сцен…`, 'success');
        store.setPackInfo({ hasUpdate: false, isApplying: false, installedVersion: result.version });
      } else {
        store.addLog(`Ошибка пака сцен: ${(result && result.error) || 'неизвестно'}`, 'error');
        store.setPackInfo({ isApplying: false, statusText: 'Сбой' });
      }
    } catch (err) {
      store.addLog(`Критическая ошибка пака: ${err.message}`, 'error');
      store.setPackInfo({ isApplying: false });
    }
  },

  _rollback: async () => {
    const a = api();
    if (!a || typeof a.rollbackPack !== 'function') return;
    if (!HomeView._rollbackArmed) {
      HomeView._rollbackArmed = true;
      store.addLog('Откат пака сцен — подтвердите повторным нажатием.', 'warn');
      if (HomeView._rollbackTimer) clearTimeout(HomeView._rollbackTimer);
      HomeView._rollbackTimer = setTimeout(() => { HomeView._disarmRollback(); store.notify(); }, ARM_MS);
      store.notify();
      return;
    }
    HomeView._disarmRollback();
    store.addLog('Откат пака сцен к предыдущей версии…', 'info');
    try {
      const result = await a.rollbackPack();
      if (!result || !result.success) store.addLog(`Откат: ${(result && result.error) || 'не выполнен'}`, 'warn');
    } catch (e) { store.addLog(`Ошибка отката: ${e.message}`, 'error'); }
  },

  _setup: async () => {
    const a = api();
    if (!a || typeof a.setup !== 'function') return;
    store.setState({ isProcessing: true });
    store.addLog('Инициализация сцен в OBS…', 'info');
    try {
      const response = await a.setup(store.getState().config.obsPath);
      if (response && response.status === 'error') store.addLog(`Ошибка OBS: ${response.message}`, 'error');
    } catch (error) {
      store.addLog(`Сбой: ${error.message}`, 'error');
    } finally {
      store.setState({ isProcessing: false });
      HomeView._loadComposite();
    }
  },

  _refresh: async () => {
    const s = store.getState();
    if (packOf(s).isRefreshing) return;
    store.setPackInfo({ isRefreshing: true });
    if (HomeView._watchdog) clearTimeout(HomeView._watchdog);
    HomeView._watchdog = setTimeout(() => {
      HomeView._watchdog = null;
      if (packOf(store.getState()).isRefreshing) {
        store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: false, message: 'Таймаут: ответ о перезагрузке не получен', ts: Date.now() } });
      }
    }, 15000);
    if (s.serverOnline) {
      store.broadcastAction('SCENES_REFRESH', { widgets: 'all', origin: 'launcher' });
    } else if (has('refreshScenes')) {
      try {
        const result = await api().refreshScenes({ widgets: 'all', origin: 'launcher' });
        store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: Boolean(result && result.ok), message: (result && result.message) || '', ts: Date.now() } });
      } catch (e) {
        store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: false, message: e.message, ts: Date.now() } });
      }
    } else {
      store.setPackInfo({ isRefreshing: false, lastRefresh: { ok: false, message: 'Нет связи с сервером', ts: Date.now() } });
    }
  },

  _clearLogs: () => {
    if (!HomeView._clearArmed) {
      HomeView._clearArmed = true;
      const btn = document.getElementById('hv-clear');
      if (btn) { btn.classList.add('is-armed'); btn.innerHTML = ic('check'); btn.title = 'Подтвердите очистку'; }
      if (HomeView._clearTimer) clearTimeout(HomeView._clearTimer);
      HomeView._clearTimer = setTimeout(() => HomeView._disarmClear(), ARM_MS);
      return;
    }
    HomeView._disarmClear();
    store.clearLogs();
  },

  mount: (params, state) => {
    const root = document.getElementById('hv-root');
    if (!root) return;
    const term = document.getElementById('hv-terminal');
    if (term) term.scrollTop = term.scrollHeight;

    HomeView._click = (e) => {
      const btn = e.target.closest('[data-hv-act]');
      if (!btn || btn.disabled) return;
      e.preventDefault();
      const act = btn.getAttribute('data-hv-act');
      if (act === 'check-all') HomeView._checkAll();
      else if (act === 'apply-core') HomeView._applyCore();
      else if (act === 'apply-pack') HomeView._applyPack();
      else if (act === 'rollback') HomeView._rollback();
      else if (act === 'setup') HomeView._setup();
      else if (act === 'refresh') HomeView._refresh();
      else if (act === 'clear-logs') HomeView._clearLogs();
      else if (act === 'mode-refresh') HomeView._loadComposite();
      else if (act === 'mode-assemble') HomeView._modeClick('assemble');
      else if (act === 'mode-disassemble') HomeView._modeClick('disassemble');
      else if (act === 'mode-rebake') HomeView._modeClick('rebake');
    };
    root.addEventListener('click', HomeView._click);

    HomeView._installCompositeBridge();
    HomeView._loadComposite();

    // Шина сервера: режим мог измениться из другого окна или по IPC-пушу.
    HomeView._unsubActions = store.onAction((action, payload) => {
      try {
        if (action === 'COMPOSITE_BUSY') {
          store.setCompositeInfo({ busy: Boolean(payload && payload.busy) });
          return;
        }
        if (action === 'COMPOSITE_MODE') {
          const p = payload || {};
          const cur = compositeOf(store.getState());
          store.setCompositeInfo({
            busy: false,
            mode: p.mode || cur.mode,
            lastResult: p.message ? { ok: p.status === 'ok', message: p.message, ts: p.ts || Date.now() } : cur.lastResult
          });
          HomeView._loadComposite();
        }
      } catch (e) {
        console.warn('[Home] Событие режимов сцен не обработано:', e);
      }
    });

    HomeView._unsub = store.subscribe((s) => {
      try {
        const sigS = statusSig(s);
        if (sigS !== HomeView._sigStatus) {
          HomeView._sigStatus = sigS;
          const tiles = document.getElementById('hv-tiles');
          if (tiles) tiles.innerHTML = statusTilesHtml(s);
          HomeView._syncAlert(s);
        }
        const sigU = updatesSig(s);
        if (sigU !== HomeView._sigUpdates) {
          HomeView._sigUpdates = sigU;
          const card = document.getElementById('hv-updates');
          if (card) card.innerHTML = updatesInnerHtml(s);
        }
        const sigC = scenesSig(s);
        if (sigC !== HomeView._sigScenes) {
          HomeView._sigScenes = sigC;
          if (!packOf(s).isRefreshing && HomeView._watchdog) { clearTimeout(HomeView._watchdog); HomeView._watchdog = null; }
          const card = document.getElementById('hv-scenes');
          if (card) card.innerHTML = scenesInnerHtml(s);
        }
        const sigM = compositeSig(s);
        if (sigM !== HomeView._sigComposite) {
          HomeView._sigComposite = sigM;
          const card = document.getElementById('hv-composite');
          if (card) card.innerHTML = compositeInnerHtml(s);
        }
        const term2 = document.getElementById('hv-terminal');
        if (term2) {
          if (s.logs.length === 0 && HomeView._renderedLogs > 0) {
            term2.innerHTML = `<div class="hv-log-empty" id="hv-log-empty">${ic('terminal')}<span>Журнал очищен…</span></div>`;
            HomeView._renderedLogs = 0;
          } else if (s.logs.length > HomeView._renderedLogs) {
            const empty = document.getElementById('hv-log-empty');
            if (empty) empty.remove();
            const fresh = s.logs.slice(HomeView._renderedLogs);
            fresh.forEach(log => term2.insertAdjacentHTML('beforeend', logEntryHtml(log, HomeView._lastFilter)));
            while (term2.querySelectorAll('.hv-log').length > 100) {
              const first = term2.querySelector('.hv-log');
              if (first) first.remove(); else break;
            }
            HomeView._renderedLogs = s.logs.length;
            term2.scrollTop = term2.scrollHeight;
          }
          const counts = logCounts(s.logs);
          const nav = document.getElementById('hv-filter');
          if (nav) nav.querySelectorAll('.hv-pill').forEach(p => {
            const em = p.querySelector('em');
            const id = p.getAttribute('data-hv-filter');
            if (em && counts[id] !== undefined) em.textContent = counts[id];
          });
        }
      } catch (err) {
        console.warn('[Home] Ошибка синхронизации:', err);
      }
    });

    console.log('[Home] v8 смонтирован (пульт + режимы сцен)');
  },

  unmount: () => {
    if (HomeView._unsub) { HomeView._unsub(); HomeView._unsub = null; }
    if (HomeView._unsubActions) { HomeView._unsubActions(); HomeView._unsubActions = null; }
    const root = document.getElementById('hv-root');
    if (root && HomeView._click) root.removeEventListener('click', HomeView._click);
    HomeView._click = null;
    if (HomeView._watchdog) { clearTimeout(HomeView._watchdog); HomeView._watchdog = null; }
    HomeView._disarmRollback();
    HomeView._disarmClear();
    HomeView._disarmMode();
  }
};