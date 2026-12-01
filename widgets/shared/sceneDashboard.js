/* ФАЙЛ: widgets/shared/sceneDashboard.js — v1 (фабрика дашбордов экранов сцен: стенд, направляющие,
   тексты, палитры, лаборатория таймера, диагностика OBS, жизненный цикл) */
import { store } from '../../js/store.js';
import { Toast } from '../../js/components/toast.js';
import { copyText } from '../../js/utils/clipboard.js';
import { setHashParams } from '../../js/utils/hashParams.js';
import {
  ic, esc, SCENE_W, SCENE_H, LIVE_TTL, BRAND_PINK, BRAND_GREEN,
  START_DEFAULTS, END_DEFAULTS, LIMITS, TEXT_MAX, PALETTES,
  TEXT_PRESETS_START, TEXT_PRESETS_END, COMMANDS_START, COMMANDS_END,
  SAFE_ZONES, TARGETS, QUICK_SECONDS,
  isTrue, clampInt, normalizeHex, sanitizeSceneText,
  normalizeStart, normalizeEnd, startOf, endOf, fmtClock, setText, val, paintRange
} from './sceneScreens.js';

const RELOAD_GRACE_MS = 9000;
const ROSTER_POLL_MS = 5000;
const CARD_ZOOM = 1.45;
const CARD_DX = 230;
const CSS_VERSION = 'v1';
const CSS_TIMEOUT = 3000;
const CSS_FILES = [
  { id: 'sc-css-base', href: `widgets/shared/sceneDashboard/styles/base.css?${CSS_VERSION}` },
  { id: 'sc-css-stage', href: `widgets/shared/sceneDashboard/styles/stage.css?${CSS_VERSION}` },
  { id: 'sc-css-panels', href: `widgets/shared/sceneDashboard/styles/panels.css?${CSS_VERSION}` }
];

const KINDS = {
  start: {
    id: 'startscreen', title: 'Экран начала', icon: 'power',
    stateAction: 'STARTSCREEN_STATE', requestAction: 'STARTSCREEN_REQUEST_STATE',
    testAction: 'STARTSCREEN_TEST', testLabel: 'Проиграть появление',
    widgetPath: 'widgets/startscreen/index.html',
    defaults: START_DEFAULTS, commands: COMMANDS_START, presets: TEXT_PRESETS_START,
    normalize: normalizeStart, confOf: startOf
  },
  end: {
    id: 'endscreen', title: 'Экран завершения', icon: 'target',
    stateAction: 'ENDSCREEN_STATE', requestAction: 'ENDSCREEN_REQUEST_STATE',
    testAction: 'ENDSCREEN_TEST', testLabel: 'Проиграть появление',
    widgetPath: 'widgets/endscreen/index.html',
    defaults: END_DEFAULTS, commands: COMMANDS_END, presets: TEXT_PRESETS_END,
    normalize: normalizeEnd, confOf: endOf
  }
};

let ctx = null;
let cssPromise = null;

/* ---------- стили: параллельные <link>, идемпотентно, никогда не реджектится ---------- */
function loadOneCss({ id, href }) {
  return new Promise((resolve) => {
    const existing = document.getElementById(id);
    if (existing) {
      if (existing.dataset.loaded === '1') { resolve(true); return; }
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.loaded = '0';
    link.onload = () => { link.dataset.loaded = '1'; resolve(true); };
    link.onerror = () => { console.error('[SceneDash:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

function preload() {
  if (cssPromise) return cssPromise;
  const t0 = performance.now();
  const all = Promise.all(CSS_FILES.map(loadOneCss)).then((r) => {
    const ok = r.every(Boolean);
    if (ok) console.log(`[SceneDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    else console.warn('[SceneDash:css] часть стилей недоступна');
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[SceneDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
  cssPromise = Promise.race([all, guard]).then((ok) => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!ok) cssPromise = null;
    return ok;
  });
  return cssPromise;
}

/* ---------- разметка ---------- */
function field(id, key, label, value, max, placeholder) {
  return `
<label class="sc-field">
<span class="sc-field-label">${esc(label)} <em class="sc-count" id="${id}-count">${String(value).length}/${max}</em></span>
<input type="text" class="sc-input" id="${id}" data-sc-key="${key}" data-sc-max="${max}" value="${esc(value)}" maxlength="${max}" placeholder="${esc(placeholder || '')}">
</label>`;
}

function area(id, key, label, value, max, rows) {
  return `
<label class="sc-field">
<span class="sc-field-label">${esc(label)} <em class="sc-count" id="${id}-count">${String(value).length}/${max}</em></span>
<textarea class="sc-textarea" id="${id}" data-sc-key="${key}" data-sc-max="${max}" data-sc-multiline="1" rows="${rows}" maxlength="${max}">${esc(value)}</textarea>
</label>`;
}

function renderKindFields(kind, c) {
  if (kind === 'start') {
    return `
${field('sc-text1', 'text1', 'Строка 1 (акцент)', c.text1, TEXT_MAX.line, 'Ало,')}
${field('sc-text2', 'text2', 'Строка 2', c.text2, TEXT_MAX.line, 'Здравствуйте,')}
${field('sc-text3', 'text3', 'Строка 3', c.text3, TEXT_MAX.line, 'Добрый вечер')}
${field('sc-status', 'statusText', 'Бейдж статуса', c.statusText, TEXT_MAX.status, 'ОЖИДАНИЕ ТРАНСЛЯЦИИ')}
${field('sc-footer', 'footerText', 'Подпись перед таймером', c.footerText, TEXT_MAX.footer, 'Заваривайте чаёк')}
${field('sc-done', 'doneText', 'Текст по окончании отсчёта', c.doneText, TEXT_MAX.done, 'ПОГНАЛИ!')}`;
  }
  return `
${area('sc-title', 'title', 'Главный текст (перенос строки разрешён)', c.title, TEXT_MAX.title, 3)}
${area('sc-subtitle', 'subtitle', 'Подзаголовок', c.subtitle, TEXT_MAX.subtitle, 2)}
${field('sc-status', 'statusText', 'Бейдж статуса', c.statusText, TEXT_MAX.status, 'ТРАНСЛЯЦИЯ ЗАВЕРШЕНА')}
<div class="sc-slider">
<span class="sc-slider-name">Размер заголовка</span>
<input type="range" id="sc-title-size" data-sc-key="titleSize" min="${LIMITS.titleSize[0]}" max="${LIMITS.titleSize[1]}" step="1" value="${c.titleSize}" aria-label="Размер заголовка">
<span class="sc-slider-val" id="sc-title-size-val">${c.titleSize}px</span>
</div>`;
}

function renderLab(kind, c) {
  const targets = TARGETS.map(t => `
<button class="sc-seg-btn ${t.id === 'all' ? 'is-active' : ''}" type="button" data-sc-act="target" data-arg="${t.id}" aria-pressed="${t.id === 'all'}" title="${esc(t.title)}">${esc(t.label)}</button>`).join('');
  if (kind === 'start') {
    const quick = QUICK_SECONDS.map(q => `
<button class="sc-btn sc-btn-ghost sc-btn-sm" type="button" data-sc-act="quick" data-arg="${q.seconds}">${esc(q.label)}</button>`).join('');
    const minutes = clampInt(c.timerMinutes, LIMITS.timerMinutes[0], LIMITS.timerMinutes[1], 5);
    return `
<section class="sc-panel" id="sc-lab">
<div class="sc-panel-head">
<span class="sc-label">Лаборатория отсчёта</span>
<span class="sc-note">Действия уходят по выбранному адресату. Оформление отсчёт не сбрасывает.</span>
</div>
<div class="sc-target">
<span class="sc-slider-name">Куда слать действия</span>
<div class="sc-seg" role="group" aria-label="Адресат действий">${targets}</div>
</div>
<div class="sc-stepper">
<span class="sc-slider-name">Минут до старта</span>
<div class="sc-stepper-box">
<button class="sc-mini-btn" type="button" data-sc-act="min-minus" id="sc-min-minus" aria-label="Уменьшить минуты">${ic('minus')}</button>
<span class="sc-stepper-val" id="sc-min-val">${minutes}</span>
<button class="sc-mini-btn" type="button" data-sc-act="min-plus" id="sc-min-plus" aria-label="Увеличить минуты">${ic('plus')}</button>
</div>
<span class="sc-unit">мин</span>
</div>
<div class="sc-lab-actions">
<button class="sc-btn sc-btn-primary sc-grow" type="button" data-sc-act="restart">${ic('sync')} Перезапустить</button>
<button class="sc-btn sc-btn-ghost" type="button" data-sc-act="pause" id="sc-pause">${ic('pause')} Пауза</button>
<button class="sc-btn sc-btn-ghost" type="button" data-sc-act="test">${ic('play')} Появление</button>
</div>
<div class="sc-quick">${quick}</div>
<div class="sc-note" id="sc-lab-note">Отсчёт идёт независимо в превью и в OBS. «Перезапустить» синхронизирует оба.</div>
</section>`;
  }
  return `
<section class="sc-panel" id="sc-lab">
<div class="sc-panel-head">
<span class="sc-label">Лаборатория финала</span>
<span class="sc-note">Проверка входной анимации карточки на выбранном адресате.</span>
</div>
<div class="sc-target">
<span class="sc-slider-name">Куда слать действия</span>
<div class="sc-seg" role="group" aria-label="Адресат действий">${targets}</div>
</div>
<div class="sc-lab-actions">
<button class="sc-btn sc-btn-primary sc-grow" type="button" data-sc-act="test">${ic('play')} Проиграть появление</button>
</div>
<div class="sc-note" id="sc-lab-note">Финальный экран — фон сцены «Конец». Чат и плеер лежат поверх него.</div>
</section>`;
}

function renderTemplate(kind, state, params) {
  const K = KINDS[kind];
  const c = K.normalize(K.confOf(state));
  const guides = params?.guides === '1';
  const view = params?.view === 'card' ? 'card' : 'scene';
  const palettes = PALETTES.map(p => `
<button class="sc-palette ${p.pink === c.accentPink && p.green === c.accentGreen ? 'is-active' : ''}" type="button" data-sc-act="palette" data-arg="${p.id}" title="${esc(p.label)}">
<span class="sc-palette-swatch" style="background:linear-gradient(135deg, ${p.pink}, ${p.green});"></span>
<span class="sc-palette-label">${esc(p.label)}</span>
</button>`).join('');
  const presets = K.presets.map(p => `
<button class="sc-preset" type="button" data-sc-act="preset" data-arg="${p.id}">${esc(p.label)}</button>`).join('');
  const chips = K.commands.map(i => `
<button class="sc-chip" type="button" data-sc-act="copy" data-arg="${esc(i.copy)}" title="${esc(i.title)}">
<span class="sc-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');
  const guideEls = SAFE_ZONES.map(z => `
<span class="sc-guide is-${z.tone}" style="left:${z.x}px;top:${z.y}px;width:${z.w}px;height:${z.h}px;"><em>${esc(z.label)}</em></span>`).join('');

  return `
<div class="sc-main" id="sc-main">
<section class="sc-card card">
<header class="sc-head">
<div class="sc-head-left">
<h3 class="sc-title">${ic(K.icon)} ${esc(K.title)}</h3>
<span class="sc-badge" id="sc-badge-server">СЕРВЕР</span>
<span class="sc-badge" id="sc-badge-state">НА ЭКРАНЕ</span>
<span class="sc-badge" id="sc-badge-source">СИГНАЛ</span>
<span class="sc-badge" id="sc-badge-extra">—</span>
</div>
<div class="sc-head-right">
<div class="sc-seg sc-seg-sm" role="group" aria-label="Режим стенда">
<button class="sc-seg-btn ${view === 'scene' ? 'is-active' : ''}" type="button" data-sc-act="view" data-arg="scene">${ic('monitor')} Сцена</button>
<button class="sc-seg-btn ${view === 'card' ? 'is-active' : ''}" type="button" data-sc-act="view" data-arg="card">${ic('search')} Крупно</button>
</div>
<button class="sc-btn sc-btn-ghost sc-btn-sm ${guides ? 'is-armed' : ''}" type="button" data-sc-act="guides" id="sc-guides-btn" aria-pressed="${guides}" title="Показать границы слоёв OBS поверх превью">${ic('layers')} Направляющие</button>
<button class="sc-btn sc-btn-primary sc-btn-sm" type="button" data-sc-act="obs-fix" id="sc-obs-fix" title="Создать источник в OBS, добавить на сцены, включить видимость и сбросить кэш">${ic('plus')} Починить источник</button>
<button class="sc-btn sc-btn-ghost sc-btn-sm" type="button" data-sc-act="obs-refresh" id="sc-obs-refresh" title="Сбросить кэш и перезагрузить источник в OBS">${ic('sync')} Перезагрузить</button>
<button class="sc-icon-btn" type="button" data-sc-act="refresh" title="Перезапустить превью" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="sc-diag" id="sc-diag">Проверяю связь…</div>
<div class="sc-roster" id="sc-roster"></div>
<div class="sc-stage" id="sc-stage" data-view="${view}">
<div class="sc-stage-inner" id="sc-stage-inner">
<div class="sc-frame-host" id="sc-frame-host"></div>
<div class="sc-guides ${guides ? '' : 'is-hidden'}" id="sc-guides">${guideEls}</div>
</div>
<div class="sc-stage-loading" id="sc-stage-loading"><div class="sc-spinner"></div><span>Загружаю экран…</span></div>
<div class="sc-stage-hud">
<span class="sc-hud-chip" id="sc-hud-view">${view === 'card' ? 'КАРТОЧКА' : 'СЦЕНА 1920×1080'}</span>
<span class="sc-hud-chip" id="sc-hud-extra">—</span>
</div>
</div>
<div class="sc-now" id="sc-now">
<span class="sc-now-ic">${ic(K.icon)}</span>
<span class="sc-now-body">
<span class="sc-now-label">Сейчас на экране</span>
<span class="sc-now-title" id="sc-now-title">Ожидание виджета</span>
<span class="sc-now-meta" id="sc-now-meta">Откройте OBS или дождитесь сигнала превью</span>
</span>
<span class="sc-now-side">
<span class="sc-now-extra" id="sc-now-extra">—</span>
<span class="sc-now-source" id="sc-now-source">НЕТ СИГНАЛА</span>
</span>
</div>
</section>
<div class="sc-grid">
<div class="sc-col">
<section class="sc-panel">
<div class="sc-panel-head">
<span class="sc-label">Тексты экрана</span>
<span class="sc-note">Применяется на лету — в превью и в OBS.</span>
</div>
<div class="sc-presets">${presets}</div>
${renderKindFields(kind, c)}
${field('sc-chat-title', 'chatTitle', 'Заголовок колодца чата', c.chatTitle, TEXT_MAX.chatTitle, 'Чат трансляции')}
${field('sc-chat-hint', 'chatHint', 'Подсказка внутри колодца', c.chatHint, TEXT_MAX.chatHint, 'Здесь появится чат')}
<label class="sc-toggle">
<span>Показывать колодец чата<em class="sc-toggle-note">фон под ленту чата справа</em></span>
<input type="checkbox" id="sc-show-chat" data-sc-key="showChatPanel" ${c.showChatPanel ? 'checked' : ''}>
<div class="sc-track"></div>
</label>
</section>
<section class="sc-panel">
<div class="sc-panel-head">
<span class="sc-label">Палитра</span>
<span class="sc-note">Акценты фона, заголовка и таймера.</span>
</div>
<div class="sc-color-row">
<span>Акцент 1</span>
<span class="sc-hex" id="sc-pink-hex">${esc(c.accentPink)}</span>
<input type="color" class="sc-color" id="sc-pink" data-sc-key="accentPink" value="${esc(c.accentPink)}" aria-label="Акцент 1">
<button class="sc-mini-btn" type="button" data-sc-act="brand" title="Вернуть фирменные цвета">${ic('sync')}</button>
</div>
<div class="sc-color-row">
<span>Акцент 2</span>
<span class="sc-hex" id="sc-green-hex">${esc(c.accentGreen)}</span>
<input type="color" class="sc-color" id="sc-green" data-sc-key="accentGreen" value="${esc(c.accentGreen)}" aria-label="Акцент 2">
</div>
<div class="sc-palettes">${palettes}</div>
<div class="sc-actions">
<button class="sc-btn sc-btn-ghost" type="button" data-sc-act="random">${ic('shuffle')} Случайный стиль</button>
<button class="sc-btn sc-btn-danger" type="button" data-sc-act="reset">${ic('trash')} Сбросить экран</button>
</div>
<div class="sc-cmds">
<div class="sc-cmds-head">${ic('twitch')} <span>Команды модераторов — клик копирует</span></div>
<div class="sc-chips">${chips}</div>
</div>
</section>
</div>
<div class="sc-col">
${renderLab(kind, c)}
<section class="sc-panel">
<div class="sc-panel-head">
<span class="sc-label">Телеметрия</span>
<span class="sc-note">Живой сигнал: OBS важнее превью.</span>
</div>
<div class="sc-tel">
<div class="sc-tel-row"><span class="sc-tel-name">Состояние</span><span class="sc-tel-val" id="sc-tel-status">—</span></div>
<div class="sc-tel-row"><span class="sc-tel-name">${kind === 'start' ? 'Осталось' : 'Заголовок'}</span><span class="sc-tel-val is-accent" id="sc-tel-extra">—</span></div>
<div class="sc-tel-row"><span class="sc-tel-name">Колодец чата</span><span class="sc-tel-val" id="sc-tel-chat">—</span></div>
<div class="sc-tel-row"><span class="sc-tel-name">Источник</span><span class="sc-tel-val" id="sc-tel-source">—</span></div>
<div class="sc-tel-row"><span class="sc-tel-name">Обновление</span><span class="sc-tel-val" id="sc-tel-updated">—</span></div>
</div>
</section>
<section class="sc-panel sc-info">
<div class="sc-panel-head"><span class="sc-label">Как это работает</span></div>
<ul class="sc-info-list">
<li><b>Это оболочка сцены.</b> Экран лежит нулевым слоем: сверху него чат, плеер, шкала цели, а выше — алерты и смайлы.</li>
<li><b>Направляющие.</b> Кнопка показывает границы слоёв OBS. Дашборд их не двигает — раскладку задаёт «Авто-настройка OBS».</li>
<li><b>Безопасный текст.</b> Всё экранируется; перенос строки в главном тексте — единственный разрешённый HTML.</li>
<li><b>Диагностика в OBS.</b> <code>http://localhost:42069/${K.id}/index.html?debug=1</code> — индикатор жизни внизу слева.</li>
</ul>
</section>
</div>
</div>
<div class="sc-toasts" id="sc-toasts"></div>
</div>`;
}

/* ---------- стенд ---------- */
class Stage {
  constructor(kind) {
    this.kind = kind;
    this.iframe = null;
    this.loaded = false;
    this.resizeObs = null;
    this.loadTimer = null;
    this.view = 'scene';
  }
  mount(params) {
    this.view = params?.view === 'card' ? 'card' : 'scene';
    const stage = document.getElementById('sc-stage');
    this.resizeObs = new ResizeObserver(() => this.scale());
    if (stage) this.resizeObs.observe(stage);
    this.createIframe();
    console.log('[SceneDash:stage] смонтирован', this.kind, this.view);
  }
  unmount() {
    if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
    this.destroyIframe();
  }
  setParams(params) {
    const next = params?.view === 'card' ? 'card' : 'scene';
    if (next !== this.view) { this.view = next; this.scale(); }
    const guides = document.getElementById('sc-guides');
    if (guides) guides.classList.toggle('is-hidden', params?.guides !== '1');
    const stage = document.getElementById('sc-stage');
    if (stage) stage.dataset.view = this.view;
    setText('sc-hud-view', this.view === 'card' ? 'КАРТОЧКА' : 'СЦЕНА 1920×1080');
  }
  refresh() { this.destroyIframe(); this.createIframe(); }
  createIframe() {
    if (this.iframe) return;
    const host = document.getElementById('sc-frame-host');
    if (!host) return;
    this.loaded = false;
    const loading = document.getElementById('sc-stage-loading');
    if (loading) loading.classList.remove('is-hidden');
    const f = document.createElement('iframe');
    f.id = 'sc-preview-iframe';
    f.className = 'sc-iframe';
    f.title = 'Превью экрана сцены';
    f.setAttribute('scrolling', 'no');
    f.src = `${KINDS[this.kind].widgetPath}?preview=1&cb=${Date.now()}`;
    f.onload = () => {
      if (this.iframe !== f) return;
      this.loaded = true;
      const l = document.getElementById('sc-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.scale();
      store.broadcastAction(KINDS[this.kind].requestAction, {});
    };
    f.onerror = () => {
      if (this.iframe !== f) return;
      const l = document.getElementById('sc-stage-loading');
      if (l) l.classList.add('is-hidden');
      if (ctx) ctx.toast.error('Не удалось загрузить превью экрана.');
    };
    host.appendChild(f);
    this.iframe = f;
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.loaded) {
        const l = document.getElementById('sc-stage-loading');
        if (l) l.classList.add('is-hidden');
      }
    }, 6000);
    this.scale();
  }
  destroyIframe() {
    clearTimeout(this.loadTimer);
    this.loadTimer = null;
    if (this.iframe) {
      const f = this.iframe;
      this.iframe = null;
      try { f.src = 'about:blank'; } catch (e) {}
      f.remove();
    }
    document.querySelectorAll('iframe#sc-preview-iframe').forEach(f => f.remove());
    this.loaded = false;
  }
  scale() {
    const stage = document.getElementById('sc-stage');
    const inner = document.getElementById('sc-stage-inner');
    if (!stage || !inner) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w <= 0 || h <= 0) return;
    const fit = Math.min(w / SCENE_W, h / SCENE_H) * 0.97;
    inner.style.width = `${SCENE_W}px`;
    inner.style.height = `${SCENE_H}px`;
    if (this.view === 'card') {
      const s = fit * CARD_ZOOM;
      inner.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)}) translate(${CARD_DX}px, 0px)`;
    } else {
      inner.style.transform = `translate(-50%, -50%) scale(${fit.toFixed(4)})`;
    }
  }
  evaluate() {
    const loading = document.getElementById('sc-stage-loading');
    if (loading && this.loaded) loading.classList.add('is-hidden');
    this.scale();
  }
}

/* ---------- контролы ---------- */
class Controls {
  constructor(kind, toast) {
    this.kind = kind;
    this.K = KINDS[kind];
    this.toast = toast;
    this.target = 'all';
    this.chipTimers = new Map();
    this._mounted = false;
  }
  mount() { this._mounted = true; this.syncTarget(); }
  unmount() {
    this._mounted = false;
    for (const t of this.chipTimers.values()) clearTimeout(t);
    this.chipTimers.clear();
  }
  conf() { return this.K.normalize(this.K.confOf(store.getState())); }
  set(patch) {
    try { store.updateConfig({ widgets: { [this.K.id]: patch } }); return true; }
    catch (e) {
      console.error('[SceneDash:controls] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }
  syncTarget() {
    const root = document.getElementById('sc-main');
    if (!root) return;
    root.querySelectorAll('[data-sc-act="target"]').forEach(b => {
      const on = b.getAttribute('data-arg') === this.target;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  setTarget(id) {
    if (!TARGETS.some(t => t.id === id)) return;
    this.target = id;
    this.syncTarget();
    this.toast.info({ preview: 'Действия уходят только в превью.', obs: 'Действия уходят в OBS — на стрим.', all: 'Действия уходят и в превью, и в OBS.' }[id]);
  }
  guard() {
    if (this.target !== 'preview' && !store.getState().serverOnline) {
      this.toast.error('Нет связи с сервером — действие в OBS не доставлено.');
      return false;
    }
    return true;
  }
  emit(action, extra) {
    if (!this.guard()) return false;
    store.broadcastAction(action, { target: this.target, ...(extra || {}) });
    return true;
  }
  minutes() {
    return clampInt(this.K.confOf(store.getState()).timerMinutes, LIMITS.timerMinutes[0], LIMITS.timerMinutes[1], 5);
  }
  stepMinutes(delta) {
    const next = clampInt(this.minutes() + delta, LIMITS.timerMinutes[0], LIMITS.timerMinutes[1], 5);
    this.set({ timerMinutes: next });
  }
  onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-sc-key')) return false;
    const key = t.getAttribute('data-sc-key');
    if (t.type === 'range') {
      const [min, max] = LIMITS[key] || [0, 100];
      const v = clampInt(t.value, min, max, min);
      paintRange(t);
      setText(`${t.id}-val`, `${v}px`);
      this.set({ [key]: v });
      return true;
    }
    if (t.type === 'color') {
      setText(key === 'accentPink' ? 'sc-pink-hex' : 'sc-green-hex', t.value);
      this.set({ [key]: t.value });
      return true;
    }
    if (t.type === 'text' || t.tagName === 'TEXTAREA') {
      const max = Number(t.getAttribute('data-sc-max')) || 80;
      const multiline = t.getAttribute('data-sc-multiline') === '1';
      const clean = sanitizeSceneText(t.value, max, multiline);
      setText(`${t.id}-count`, `${clean.length}/${max}`);
      this.set({ [key]: clean });
      return true;
    }
    return false;
  }
  onChange(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-sc-key') || t.type !== 'checkbox') return false;
    const key = t.getAttribute('data-sc-key');
    this.set({ [key]: t.checked });
    if (key === 'showChatPanel') this.toast.info(t.checked ? 'Колодец чата показан.' : 'Колодец чата скрыт — лента останется поверх фона.');
    return true;
  }
  palette(id) {
    const p = PALETTES.find(x => x.id === id);
    if (!p) return;
    if (this.set({ accentPink: p.pink, accentGreen: p.green })) this.toast.success(`Палитра «${p.label}» применена.`);
  }
  preset(id) {
    const p = this.K.presets.find(x => x.id === id);
    if (!p) return;
    const patch = this.kind === 'start'
      ? { text1: p.text1, text2: p.text2, text3: p.text3 }
      : { title: p.title, subtitle: p.subtitle };
    if (this.set(patch)) this.toast.success(`Текст «${p.label}» применён.`);
  }
  random() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const p = pick(PALETTES);
    const t = pick(this.K.presets);
    const patch = this.kind === 'start'
      ? { accentPink: p.pink, accentGreen: p.green, text1: t.text1, text2: t.text2, text3: t.text3 }
      : { accentPink: p.pink, accentGreen: p.green, title: t.title, subtitle: t.subtitle, titleSize: 60 + Math.floor(Math.random() * 50) };
    if (this.set(patch)) this.toast.success('Случайный стиль применён.');
  }
  reset() {
    try {
      store.resetWidgetToDefaults(this.K.id);
      this.toast.success('Настройки экрана сброшены.');
    } catch (e) {
      console.error('[SceneDash:controls] Сброс не удался:', e);
      this.toast.error('Сброс не удался.');
    }
  }
  async copyChip(chip, text) {
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    const iconEl = chip.querySelector('.sc-chip-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    chip.classList.add('is-copied');
    const old = this.chipTimers.get(chip);
    if (old) clearTimeout(old);
    this.chipTimers.set(chip, setTimeout(() => {
      this.chipTimers.delete(chip);
      if (!chip.isConnected) return;
      chip.classList.remove('is-copied');
      const el = chip.querySelector('.sc-chip-ic');
      if (el) el.innerHTML = ic('copy');
    }, 1400));
  }
  render(state, live) {
    if (!this._mounted) return;
    const c = this.K.normalize(this.K.confOf(state));
    const root = document.getElementById('sc-main');
    if (!root) return;
    root.querySelectorAll('[data-sc-key]').forEach(el => {
      const key = el.getAttribute('data-sc-key');
      const v = c[key];
      if (v === undefined || document.activeElement === el) return;
      if (el.type === 'checkbox') {
        if (el.checked !== Boolean(v)) el.checked = Boolean(v);
      } else if (el.type === 'color') {
        if (el.value !== String(v)) el.value = String(v);
      } else if (el.type === 'range') {
        if (el.value !== String(v)) el.value = String(v);
        paintRange(el);
      } else if (el.value !== String(v)) {
        el.value = String(v);
      }
      if (el.type === 'text' || el.tagName === 'TEXTAREA') {
        const max = Number(el.getAttribute('data-sc-max')) || 80;
        setText(`${el.id}-count`, `${String(v).length}/${max}`);
      }
    });
    setText('sc-pink-hex', c.accentPink);
    setText('sc-green-hex', c.accentGreen);
    if (this.kind === 'end') setText('sc-title-size-val', `${c.titleSize}px`);
    root.querySelectorAll('[data-sc-act="palette"]').forEach(b => {
      const p = PALETTES.find(x => x.id === b.getAttribute('data-arg'));
      const on = Boolean(p) && p.pink === c.accentPink && p.green === c.accentGreen;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (this.kind === 'start') {
      const m = this.minutes();
      setText('sc-min-val', m);
      const minus = document.getElementById('sc-min-minus');
      const plus = document.getElementById('sc-min-plus');
      if (minus) minus.disabled = m <= LIMITS.timerMinutes[0];
      if (plus) plus.disabled = m >= LIMITS.timerMinutes[1];
      const pause = document.getElementById('sc-pause');
      if (pause) {
        const paused = Boolean(live && live.paused);
        pause.innerHTML = paused ? `${ic('play')} Продолжить` : `${ic('pause')} Пауза`;
        pause.classList.toggle('is-armed', paused);
        pause.disabled = Boolean(live && live.done);
      }
    }
  }
}

/* ---------- фабрика ---------- */
export function createSceneDashboard(kind) {
  const K = KINDS[kind] || KINDS.start;

  function pickLive() {
    if (!ctx) return null;
    const now = Date.now();
    const { obs, preview } = ctx.live;
    if (obs && now - obs.ts < LIVE_TTL) return obs;
    if (preview && now - preview.ts < LIVE_TTL) return preview;
    return null;
  }
  function obsFresh() { return Boolean(ctx && ctx.live.obs && Date.now() - ctx.live.obs.ts < LIVE_TTL); }
  function obsWidgets() { return ctx ? ctx.roster.filter(w => w.source === 'obs') : []; }
  function hasObs() { return obsWidgets().some(w => w.widget === K.id); }
  function inGrace() { return Boolean(ctx && Date.now() < ctx.busyUntil); }
  function requestRoster() { store.broadcastAction('WIDGET_ROSTER_REQUEST', {}); }

  function setBadge(id, cls, text) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = `sc-badge ${cls}`;
    el.innerHTML = `<span class="sc-badge-dot"></span>${text}`;
  }

  function renderRoster(state) {
    const el = document.getElementById('sc-roster');
    if (!el || !ctx) return;
    const obs = obsWidgets();
    const sig = `${state.serverOnline}|${obs.map(w => w.widget + (w.master ? '*' : '')).join(',')}`;
    if (sig === ctx._rosterSig) return;
    ctx._rosterSig = sig;
    if (!obs.length) {
      const text = !state.serverOnline ? 'Нет связи с сервером лаунчера.' : (inGrace() ? 'Перезапускаю источник…' : 'Получаю список виджетов из OBS…');
      el.innerHTML = `<span class="sc-roster-empty">${esc(text)}</span>`;
      return;
    }
    const html = obs.map(w => `<span class="sc-roster-chip ${w.widget === K.id ? 'is-self' : ''}">${esc(w.widget)}${w.master ? '<em>master</em>' : ''}</span>`).join('');
    el.innerHTML = `<span class="sc-roster-label">В OBS сейчас:</span>${html}`;
  }

  function renderDiag(state) {
    const el = document.getElementById('sc-diag');
    if (!el || !ctx) return;
    const online = state.serverOnline;
    const fresh = obsFresh();
    const listed = hasObs();
    const total = obsWidgets().length;
    let text, level = 'ok';
    if (!online) { text = 'Сервер лаунчера недоступен. Запустите лаунчер через npm start.'; level = 'error'; }
    else if (fresh) { text = `OBS-экран на связи. Это фон сцены: чат, плеер и алерты лежат поверх. Направляющие показывают границы слоёв.`; }
    else if (inGrace()) { text = 'Перезапускаю источник в OBS. Первый пакет состояния придёт в течение 5 секунд.'; }
    else if (listed) { text = `Источник ${K.id} в OBS подключён, ждём первый пакет состояния. Если статус не меняется — «Перезагрузить».`; level = 'warn'; }
    else if (total === 0) { text = 'Реестр виджетов ещё не получен. Откройте OBS со сценами пака или «Авто-настройка OBS» на Дашборде.'; level = 'warn'; }
    else { text = `В OBS живут ${total} виджетов, но «${K.id}» среди них нет. Нажмите «Починить источник».`; level = 'error'; }
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('is-error', level === 'error');
    el.classList.toggle('is-warn', level === 'warn');
  }

  function liveRemaining(live) {
    if (!live) return 0;
    if (!live.running || live.paused || live.done) return Math.max(0, live.remaining);
    return Math.max(0, live.remaining - Math.floor((Date.now() - live.ts) / 1000));
  }

  function renderStatus(state, live) {
    const c = K.normalize(K.confOf(state));
    const online = Boolean(state.serverOnline);
    setBadge('sc-badge-server', online ? 'sc-badge-live' : 'sc-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
    setBadge('sc-badge-state', 'sc-badge-live', 'НА ЭКРАНЕ');
    setBadge('sc-badge-source',
      live ? (live.source === 'obs' ? 'sc-badge-live' : 'sc-badge-info') : 'sc-badge-off',
      live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

    let extraBadge = '—';
    let nowTitle = 'Ожидание виджета';
    let nowMeta = 'Откройте OBS или дождитесь сигнала превью';
    let nowExtra = '—';
    let hudExtra = '—';
    let telStatus = 'нет сигнала';
    let telExtra = '—';

    if (kind === 'start') {
      const rem = live ? liveRemaining(live) : c.timerMinutes * 60;
      const done = live ? live.done : rem <= 0;
      const paused = Boolean(live && live.paused);
      const clock = done ? (c.doneText || 'ПОГНАЛИ!') : fmtClock(rem);
      extraBadge = done ? 'ОТСЧЁТ ЗАВЕРШЁН' : (paused ? `ПАУЗА ${clock}` : `ДО СТАРТА ${clock}`);
      hudExtra = clock;
      nowTitle = `${c.text1} ${c.text2} ${c.text3}`.trim();
      nowMeta = done ? 'Отсчёт завершён — можно переключать сцену' : `${c.footerText} · осталось ${clock}`;
      nowExtra = clock;
      telStatus = done ? 'завершён' : (paused ? 'пауза' : (live && live.running ? 'идёт' : 'ожидание'));
      telExtra = clock;
      setBadge('sc-badge-extra', done ? 'sc-badge-live' : (paused ? 'sc-badge-warn' : 'sc-badge-info'), extraBadge);
    } else {
      extraBadge = `ЗАГОЛОВОК ${c.titleSize}px`;
      hudExtra = `${c.titleSize}px`;
      nowTitle = c.title.replace(/\n/g, ' ');
      nowMeta = c.subtitle.replace(/\n/g, ' ');
      nowExtra = 'ФИНАЛ';
      telStatus = 'финальный экран';
      telExtra = `${c.titleSize}px`;
      setBadge('sc-badge-extra', 'sc-badge-info', extraBadge);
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
    if (fix) fix.classList.toggle('sc-btn-primary', !obsFresh() && !inGrace());
  }

  function evaluate() {
    if (!ctx) return;
    try {
      const state = store.getState();
      const live = pickLive();
      renderDiag(state);
      renderRoster(state);
      renderStatus(state, live);
      ctx.stage.evaluate();
      ctx.controls.render(state, live);
    } catch (e) {
      console.error('[SceneDash] evaluate провален:', e);
    }
  }

  function onClick(e) {
    if (!ctx) return;
    const btn = e.target.closest('[data-sc-act]');
    if (!btn || btn.disabled) return;
    const act = btn.getAttribute('data-sc-act');
    const arg = btn.getAttribute('data-arg');
    e.preventDefault();
    switch (act) {
      case 'refresh':
        btn.classList.add('is-spin');
        setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900);
        ctx.stage.refresh();
        ctx.toast.info('Превью перезапущено.');
        return;
      case 'view':
        setHashParams({ view: arg === 'card' ? 'card' : null, id: K.id });
        return;
      case 'guides': {
        const on = !btn.classList.contains('is-armed');
        setHashParams({ guides: on ? '1' : null, id: K.id });
        return;
      }
      case 'obs-refresh':
        if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
        ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
        ctx._rosterSig = '';
        btn.classList.add('is-spin');
        setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1200);
        store.broadcastAction('SCENES_REFRESH', { widgets: [K.id], origin: `${K.id}-dash` });
        ctx.toast.info('Перезагружаю источник экрана в OBS…');
        evaluate();
        return;
      case 'obs-fix':
        if (!store.getState().serverOnline) { ctx.toast.error('Нет связи с сервером лаунчера.'); return; }
        ctx.busyUntil = Date.now() + RELOAD_GRACE_MS;
        ctx._rosterSig = '';
        btn.classList.add('is-spin');
        setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 1600);
        store.broadcastAction('SCENES_ENSURE', { id: K.id, origin: `${K.id}-dash` });
        ctx.toast.info('Проверяю и чиню источник экрана в OBS…');
        evaluate();
        return;
      case 'target': ctx.controls.setTarget(arg); return;
      case 'palette': ctx.controls.palette(arg); return;
      case 'preset': ctx.controls.preset(arg); return;
      case 'brand':
        if (ctx.controls.set({ accentPink: BRAND_PINK, accentGreen: BRAND_GREEN })) ctx.toast.info('Цвета возвращены к фирменным.');
        return;
      case 'random': ctx.controls.random(); return;
      case 'reset': ctx.controls.reset(); return;
      case 'copy': ctx.controls.copyChip(btn, arg || ''); return;
      case 'test':
        if (ctx.controls.emit(K.testAction, {})) ctx.toast.success('Появление проиграно.');
        return;
      case 'min-minus': ctx.controls.stepMinutes(-1); return;
      case 'min-plus': ctx.controls.stepMinutes(1); return;
      case 'restart':
        if (ctx.controls.emit('STARTSCREEN_TIMER_RESTART', { minutes: ctx.controls.minutes() })) ctx.toast.success('Отсчёт перезапущен.');
        return;
      case 'quick':
        if (ctx.controls.emit('STARTSCREEN_TIMER_SET', { seconds: Number(arg) || 0 })) ctx.toast.success(Number(arg) > 0 ? `Отсчёт: ${fmtClock(Number(arg))}.` : 'Показан финальный текст.');
        return;
      case 'pause': {
        const live = pickLive();
        const next = !(live && live.paused);
        if (ctx.controls.emit('STARTSCREEN_TIMER_PAUSE', { paused: next })) ctx.toast.info(next ? 'Отсчёт на паузе.' : 'Отсчёт продолжен.');
        return;
      }
      default: return;
    }
  }

  function mount(params, state) {
    const root = document.getElementById('sc-main');
    if (!root) return;
    unmount();
    preload();
    const toast = new Toast(document.getElementById('sc-toasts'), { className: 'sc-toast' });
    ctx = {
      kind, root, toast,
      stage: new Stage(kind),
      controls: new Controls(kind, toast),
      live: { obs: null, preview: null },
      roster: [], busyUntil: 0, _rosterSig: '', _lastRosterPoll: 0,
      unsub: null, unsubAction: null, tick: null, handlers: {}
    };
    ctx.stage.mount(params);
    ctx.controls.mount();
    ctx.handlers.click = (e) => onClick(e);
    ctx.handlers.input = (e) => ctx.controls.onInput(e);
    ctx.handlers.change = (e) => ctx.controls.onChange(e);
    root.addEventListener('click', ctx.handlers.click);
    root.addEventListener('input', ctx.handlers.input);
    root.addEventListener('change', ctx.handlers.change);
    ctx.unsub = store.subscribe(() => evaluate());
    ctx.unsubAction = store.onAction((action, payload) => {
      if (!ctx) return;
      if (action === 'WIDGET_ROSTER') {
        ctx.roster = Array.isArray(payload && payload.widgets) ? payload.widgets : [];
        evaluate();
        return;
      }
      if (action === 'SCENES_REFRESH_RESULT' || action === 'SCENES_ENSURE_RESULT') {
        const p = payload || {};
        ctx.busyUntil = Date.now() + 6000;
        ctx._rosterSig = '';
        ctx.toast.show(p.message || 'Готово', p.ok ? 'success' : 'error');
        setTimeout(() => {
          if (!ctx) return;
          store.broadcastAction(K.requestAction, {});
          requestRoster();
        }, 1400);
        evaluate();
        return;
      }
      if (action !== K.stateAction || !payload) return;
      const source = payload.source === 'obs' ? 'obs' : 'preview';
      ctx.live[source] = {
        source,
        remaining: Number(payload.remaining) || 0,
        running: Boolean(payload.running),
        paused: Boolean(payload.paused),
        done: Boolean(payload.done),
        minutes: Number(payload.minutes) || 0,
        titleSize: Number(payload.titleSize) || 85,
        showChatPanel: payload.showChatPanel !== false,
        master: Boolean(payload.master),
        ts: Number(payload.ts || Date.now())
      };
      if (source === 'obs') ctx.busyUntil = 0;
      evaluate();
    });
    ctx.tick = setInterval(() => {
      evaluate();
      const now = Date.now();
      if (now - ctx._lastRosterPoll >= ROSTER_POLL_MS) {
        ctx._lastRosterPoll = now;
        requestRoster();
      }
    }, 1000);
    evaluate();
    store.broadcastAction(K.requestAction, {});
    requestRoster();
    ctx._lastRosterPoll = Date.now();
    console.log(`[SceneDash] ${K.id} смонтирован`, params);
  }

  function onParamsChange(params) {
    if (!ctx) return false;
    if ((params?.id || 'player') !== K.id) return false;
    ctx.stage.setParams(params);
    const btn = document.getElementById('sc-guides-btn');
    if (btn) {
      const on = params?.guides === '1';
      btn.classList.toggle('is-armed', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const root = document.getElementById('sc-main');
    if (root) {
      root.querySelectorAll('[data-sc-act="view"]').forEach(b => {
        const on = b.getAttribute('data-arg') === (params?.view === 'card' ? 'card' : 'scene');
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    return true;
  }

  function unmount() {
    if (!ctx) return;
    console.log('[SceneDash] Размонтирование');
    if (ctx.unsub) ctx.unsub();
    if (ctx.unsubAction) ctx.unsubAction();
    if (ctx.tick) clearInterval(ctx.tick);
    if (ctx.root && ctx.handlers) {
      ctx.root.removeEventListener('click', ctx.handlers.click);
      ctx.root.removeEventListener('input', ctx.handlers.input);
      ctx.root.removeEventListener('change', ctx.handlers.change);
    }
    ctx.controls.unmount();
    ctx.stage.unmount();
    ctx = null;
    document.querySelectorAll('iframe#sc-preview-iframe').forEach(f => f.remove());
  }

  return {
    render: (state, params) => renderTemplate(kind, state, params),
    preload,
    mount,
    onParamsChange,
    unmount
  };
}