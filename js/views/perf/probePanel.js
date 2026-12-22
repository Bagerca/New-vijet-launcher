// ФАЙЛ: js/views/perf/probePanel.js
/* ФАЙЛ: js/views/perf/probePanel.js — v1
* ЗОНД ВИДЖЕТОВ: панель наблюдения за состоянием оверлеев OBS.
*
* ЗАЧЕМ ОТДЕЛЬНЫЙ МОДУЛЬ: таблица выросла из «списка цифр» в инструмент
* проверки. Главный вопрос стримера — «сон сцены работает?». Раньше на него
* отвечали глазами по колонке анимаций, и это давало ложные диагнозы:
* ноль анимаций выглядит одинаково у спящего виджета и у бодрствующего без
* движения. Теперь панель сверяет НАБЛЮДАЕМОЕ состояние с ОЖИДАЕМЫМ по
* манифесту раскладки и выносит вердикт числом расхождений.
*
* СОСТАВ:
*   • полоса сцен манифеста: активная подсвечена, у каждой — сколько виджетов
*     должно бодрствовать; клик выбирает сцену для матрицы (OBS не переключает);
*   • постоянная панель управления: поиск, фильтр статуса, сортировка,
*     направление, группировка, плотность, показ спящих, порог устаревания,
*     порог тревоги по анимациям, сброс/сохранение вида, копирование, экспорт;
*   • таблица: статус, принадлежность сценам, нагрузка, крутящиеся/объявленные
*     анимации, DOM, heap;
*   • карточка виджета (выезжает справа): метрики, история, сцены, вердикт, JSON;
*   • матрица «виджет × сцена» с наложением наблюдаемого состояния;
*   • сохранённые виды (localStorage) и отмена сброса.
*
* ИНТЕГРАЦИЯ БЕЗ ПРАВОК perfView: модуль получает данные через
* dom.renderProbes(rows, supported), сам подписывается на SCENE_ACTIVE и сам
* монтируется в #pf-probe-root. Повторный вызов render() только обновляет
* динамические части — фокус в полях не теряется, слушатели не двоится.
*
* Стили: css/views/probe.css (префикс pb-). Никакого инжекта <style>.
*/
import { store } from '../../store.js';
import { icons } from '../../utils/icons.js';
import { copyText } from '../../utils/clipboard.js';

const VIEWS_KEY = 'sp_perf_probe_views_v1';
const VIEWS_MAX = 4;
const UNDO_MS = 9000;
const TOAST_MS = 2600;
const MANIFEST_HTTP = 'http://127.0.0.1:42069/data/pack-manifest.json';

const SORTS = [
  { id: 'load', label: 'Нагрузка' },
  { id: 'anims', label: 'Анимации' },
  { id: 'nodes', label: 'DOM' },
  { id: 'heap', label: 'Heap' },
  { id: 'age', label: 'Давность' },
  { id: 'id', label: 'Имя' },
  { id: 'status', label: 'Статус' }
];

const FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'awake', label: 'Активные' },
  { id: 'asleep', label: 'Спящие' },
  { id: 'bad', label: 'Расхождения' }
];

const DEFAULTS = {
  q: '', filter: 'all', sort: 'load', dir: 'desc',
  group: true, dense: false, showSleep: true,
  staleAt: 15, animAlarm: 60
};

const state = {
  ...DEFAULTS,
  root: null,
  rows: [],
  supported: null,
  scene: null, sceneWidgets: null, sceneOk: false, sceneLayers: false, sceneTs: 0,
  manifest: null, manifestState: 'idle', manifestError: '',
  membership: new Map(),
  matrixScene: null,
  drawerKey: null, drawerJson: false,
  views: [],
  undo: null, undoTimer: null,
  toastTimer: null,
  sceneBound: false,
  bound: false,
  sig: {}
};

/* ------------------------------------------------------------------ утилиты */
const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n1 = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);
const int = (v) => (Number(v) || 0).toLocaleString('ru-RU');
const dash = (v) => (v === null || v === undefined ? '—' : int(v));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function fmtAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} с`;
  return `${Math.floor(s / 60)} м ${s % 60} с`;
}

function shortScene(name) {
  const m = String(name || '').match(/\[Сцена\]\s*(.+)$/);
  return (m ? m[1] : String(name || 'Сцена')).trim();
}

function sceneGlyph(name) {
  const s = String(name || '').trim();
  const first = Array.from(s)[0] || '•';
  return /[\p{Extended_Pictographic}]/u.test(first) ? first : '•';
}

function setText(id, value) {
  const el = state.root && state.root.querySelector('#' + id);
  const next = String(value);
  if (el && el.textContent !== next) el.textContent = next;
}

function setHtml(el, html, sigKey) {
  if (!el) return;
  if (state.sig[sigKey] === html) return;
  state.sig[sigKey] = html;
  el.innerHTML = html;
}

/* -------------------------------------------------------------- манифест */
function manifestRelative() {
  try { return new URL('../../../data/pack-manifest.json', import.meta.url).href; }
  catch (e) { return '../../data/pack-manifest.json'; }
}

function buildMembership(manifest) {
  const map = new Map();
  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  const widgets = Array.isArray(manifest.widgets) ? manifest.widgets : [];
  const layout = manifest.layout && typeof manifest.layout === 'object' ? manifest.layout : {};
  widgets.forEach(w => { if (w && w.id) map.set(String(w.id).toLowerCase(), new Set()); });
  scenes.forEach((scene, idx) => {
    const rows = Array.isArray(layout[scene]) ? layout[scene] : [];
    rows.forEach(r => {
      const ref = String((r && r.ref) || '');
      if (!ref.startsWith('widget:')) return;
      const id = ref.slice(7).toLowerCase();
      if (!map.has(id)) map.set(id, new Set());
      map.get(id).add(idx);
    });
  });
  return map;
}

async function loadManifest() {
  if (state.manifestState === 'loading' || state.manifestState === 'ready') return;
  state.manifestState = 'loading';
  const urls = [MANIFEST_HTTP, manifestRelative()];
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json();
      if (!data || !Array.isArray(data.scenes) || !Array.isArray(data.widgets)) continue;
      state.manifest = data;
      state.membership = buildMembership(data);
      state.manifestState = 'ready';
      state.manifestError = '';
      if (state.matrixScene === null) state.matrixScene = activeSceneIndex();
      render();
      return;
    } catch (e) { state.manifestError = (e && e.message) || 'недоступен'; }
  }
  state.manifestState = 'error';
  render();
}

function scenes() {
  return state.manifest && Array.isArray(state.manifest.scenes) ? state.manifest.scenes : [];
}

function activeSceneIndex() {
  const list = scenes();
  if (!state.scene) return -1;
  return list.indexOf(state.scene);
}

/** Ожидание по манифесту: true — виджет на активной сцене, false — вне, null — неизвестно. */
function expectedAwake(id) {
  if (state.manifestState !== 'ready' || state.sceneLayers || !state.sceneOk) return null;
  const idx = activeSceneIndex();
  if (idx < 0) return null;
  const set = state.membership.get(String(id || '').toLowerCase());
  if (!set) return null;
  return set.has(idx);
}

function mismatchOf(row) {
  const exp = expectedAwake(row.id);
  if (exp === null) return false;
  return exp === row.asleep; // exp true (должен бодрствовать) + asleep true = расхождение
}

/* ------------------------------------------------------- подписка на сцену */
function bindScene() {
  if (state.sceneBound) return;
  state.sceneBound = true;
  // Один долгоживущий слушатель: пишет два поля, DOM не трогает, таймеров нет.
  store.onAction((action, payload) => {
    if (action !== 'SCENE_ACTIVE' || !payload) return;
    state.scene = payload.scene || null;
    state.sceneWidgets = Array.isArray(payload.widgets) ? payload.widgets.map(x => String(x).toLowerCase()) : null;
    state.sceneOk = Boolean(payload.ok);
    state.sceneLayers = Boolean(payload.layers);
    state.sceneTs = Number(payload.ts) || Date.now();
    if (state.matrixScene === null) state.matrixScene = activeSceneIndex();
    if (state.root && state.root.isConnected) render();
  });
}

/* ------------------------------------------------------------ выборка */
function visibleRows() {
  let list = state.rows.slice();
  const q = state.q.trim().toLowerCase();
  if (q) list = list.filter(r => r.id.includes(q) || r.source.includes(q));
  if (!state.showSleep) list = list.filter(r => !r.asleep);
  if (state.filter === 'awake') list = list.filter(r => !r.asleep);
  else if (state.filter === 'asleep') list = list.filter(r => r.asleep);
  else if (state.filter === 'bad') list = list.filter(mismatchOf);

  const dir = state.dir === 'asc' ? 1 : -1;
  const val = (r) => {
    switch (state.sort) {
      case 'anims': return r.anims === null ? -1 : r.anims;
      case 'nodes': return r.nodes === null ? -1 : r.nodes;
      case 'heap': return r.heapMb === null ? -1 : r.heapMb;
      case 'age': return r.age || 0;
      case 'status': return (mismatchOf(r) ? 2 : (r.asleep ? 0 : 1));
      case 'id': return r.id;
      default: return r.load === null ? -1 : r.load;
    }
  };
  list.sort((a, b) => {
    const va = val(a), vb = val(b);
    if (typeof va === 'string') return va.localeCompare(vb, 'ru') * dir;
    if (va !== vb) return (va - vb) * dir;
    return a.id.localeCompare(b.id, 'ru');
  });
  return list;
}

function totals() {
  const t = {
    total: state.rows.length, awake: 0, asleep: 0, bad: 0, stale: 0,
    anims: 0, animsTotal: 0, nodes: 0, heapMb: 0, loadMax: 0, loadKnown: false,
    alarm: 0, obs: 0, preview: 0
  };
  for (const r of state.rows) {
    if (r.asleep) t.asleep++; else t.awake++;
    if (mismatchOf(r)) t.bad++;
    if (r.age > state.staleAt * 1000) t.stale++;
    if (r.source === 'obs') t.obs++; else t.preview++;
    t.anims += r.anims || 0;
    t.animsTotal += r.animsTotal || 0;
    t.nodes += r.nodes || 0;
    t.heapMb += r.heapMb || 0;
    if ((r.anims || 0) >= state.animAlarm) t.alarm++;
    if (r.load !== null) { t.loadKnown = true; t.loadMax = Math.max(t.loadMax, r.load); }
  }
  t.heapMb = Math.round(t.heapMb * 10) / 10;
  return t;
}

/* ------------------------------------------------------------- разметка */
function skeleton() {
  const filterBtns = FILTERS.map(f => `
<button class="pb-seg-btn${f.id === state.filter ? ' is-active' : ''}" type="button" data-pb-filter="${f.id}" aria-pressed="${f.id === state.filter}">${esc(f.label)}</button>`).join('');
  const sortOpts = SORTS.map(s => `<option value="${s.id}"${s.id === state.sort ? ' selected' : ''}>${esc(s.label)}</option>`).join('');

  return `
<div class="pb-shell${state.dense ? ' is-dense' : ''}" id="pb-shell">

  <header class="pb-head">
    <div class="pb-head-l">
      <span class="pb-head-ic">${ic('layers')}</span>
      <span class="pb-head-txt">
        <span class="pb-title">Зонд виджетов</span>
        <span class="pb-sub" id="pb-sub">Ожидание телеметрии…</span>
      </span>
    </div>
    <div class="pb-head-r">
      <span class="pb-chip" id="pb-count">—</span>
      <span class="pb-chip pb-chip-split" id="pb-sleep">—</span>
      <span class="pb-verdict" id="pb-verdict">—</span>
      <span class="pb-chip pb-chip-quiet" id="pb-support">longtask: —</span>
    </div>
  </header>

  <div class="pb-scenes" id="pb-scenes"></div>

  <div class="pb-controls">
    <label class="pb-field pb-field-search">
      <span class="pb-field-ic">${ic('search')}</span>
      <input type="text" id="pb-q" class="pb-input" placeholder="Поиск виджета…" value="${esc(state.q)}" aria-label="Поиск виджета">
      <button class="pb-clear" type="button" data-pb-act="clear-q" title="Очистить поиск" aria-label="Очистить поиск">${ic('close')}</button>
    </label>

    <div class="pb-seg" role="group" aria-label="Фильтр статуса">${filterBtns}</div>

    <label class="pb-field pb-field-sort">
      <span class="pb-field-label">Сортировка</span>
      <select class="pb-select" id="pb-sort" aria-label="Поле сортировки">${sortOpts}</select>
      <button class="pb-icon-btn" type="button" data-pb-act="dir" id="pb-dir" title="Направление сортировки" aria-label="Направление сортировки">${ic('chevronDown')}</button>
    </label>

    <label class="pb-switch"><input type="checkbox" id="pb-group"${state.group ? ' checked' : ''}><span class="pb-track"></span><span class="pb-switch-label">Группы</span></label>
    <label class="pb-switch"><input type="checkbox" id="pb-dense"${state.dense ? ' checked' : ''}><span class="pb-track"></span><span class="pb-switch-label">Компакт</span></label>
    <label class="pb-switch"><input type="checkbox" id="pb-showsleep"${state.showSleep ? ' checked' : ''}><span class="pb-track"></span><span class="pb-switch-label">Спящие</span></label>

    <label class="pb-range">
      <span class="pb-range-label">Устаревание <em id="pb-stale-val">${state.staleAt} с</em></span>
      <input type="range" id="pb-stale" min="5" max="30" step="1" value="${state.staleAt}" aria-label="Порог устаревания, секунды">
    </label>

    <label class="pb-range">
      <span class="pb-range-label">Тревога по анимациям <em id="pb-alarm-val">${state.animAlarm}</em></span>
      <input type="range" id="pb-alarm" min="10" max="200" step="5" value="${state.animAlarm}" aria-label="Порог тревоги по числу анимаций">
    </label>

    <div class="pb-actions">
      <button class="pb-btn" type="button" data-pb-act="reset" title="Вернуть вид по умолчанию">${ic('sync')} Сбросить</button>
      <button class="pb-btn" type="button" data-pb-act="save" title="Сохранить текущий вид">${ic('plus')} Вид</button>
      <button class="pb-btn" type="button" data-pb-act="copy" title="Скопировать отчёт текстом">${ic('copy')} Отчёт</button>
      <button class="pb-btn pb-btn-accent" type="button" data-pb-act="export" title="Скачать снимок JSON">${ic('download')} JSON</button>
    </div>
  </div>

  <div class="pb-views" id="pb-views"></div>
  <div class="pb-undo is-hidden" id="pb-undo"></div>

  <div class="pb-tablewrap">
    <div class="pb-thead">
      <span>Виджет</span><span>Статус</span><span>Сцены</span>
      <span>Нагрузка main-thread</span><span class="pb-r">%</span>
      <span class="pb-r">Анимации</span><span class="pb-r">DOM</span><span class="pb-r">Heap</span><span></span>
    </div>
    <div class="pb-tbody" id="pb-tbody"></div>
    <div class="pb-empty is-hidden" id="pb-empty"></div>
  </div>

  <footer class="pb-foot" id="pb-foot"></footer>

  <section class="pb-matrixwrap">
    <header class="pb-matrixhead">
      <span class="pb-matrixtitle">${ic('box')} Карта сцен</span>
      <span class="pb-matrixnote" id="pb-matrixnote"></span>
    </header>
    <div class="pb-matrix" id="pb-matrix"></div>
  </section>

  <div class="pb-scrim is-hidden" id="pb-scrim" data-pb-act="close-drawer"></div>
  <aside class="pb-drawer is-hidden" id="pb-drawer" aria-label="Карточка виджета"></aside>
  <div class="pb-toast is-hidden" id="pb-toast"></div>
</div>`;
}

/* -------------------------------------------------------------- отрисовка */
function renderHead(t) {
  const sceneName = state.scene ? shortScene(state.scene) : null;
  const sub = state.rows.length === 0
    ? 'Откройте OBS со сценами пака — данные приходят вместе с телеметрией каждые 4–10 секунд.'
    : (sceneName
      ? `Активная сцена: ${sceneName}${state.sceneLayers ? ' · режим слоёв' : ''} · ${t.obs} OBS / ${t.preview} превью`
      : `Сцена неизвестна — сон не проверяется · ${t.obs} OBS / ${t.preview} превью`);
  setText('pb-sub', sub);
  setText('pb-count', `${t.total} с зондом`);
  setText('pb-sleep', `${t.asleep} спят · ${t.awake} активны`);
  setText('pb-support', `longtask: ${state.supported === null ? '—' : (state.supported ? 'есть' : 'нет')}`);

  const el = state.root.querySelector('#pb-verdict');
  if (!el) return;
  let cls = 'pb-verdict', text = '—';
  if (state.manifestState !== 'ready') { cls += ' is-idle'; text = 'манифест не загружен'; }
  else if (!state.sceneOk || !state.scene) { cls += ' is-idle'; text = 'сцена неизвестна'; }
  else if (state.sceneLayers) { cls += ' is-idle'; text = 'режим слоёв'; }
  else if (t.bad > 0) { cls += ' is-bad'; text = `${t.bad} расхождени${t.bad === 1 ? 'е' : 'й'}`; }
  else { cls += ' is-ok'; text = 'сон корректен'; }
  if (el.className !== cls) el.className = cls;
  if (el.textContent !== text) el.textContent = text;
}

function renderScenes() {
  const host = state.root.querySelector('#pb-scenes');
  if (!host) return;
  const list = scenes();
  if (!list.length) {
    const msg = state.manifestState === 'error'
      ? `Манифест раскладки недоступен (${state.manifestError || 'нет ответа'}). Карта сцен и проверка сна отключены.`
      : 'Читаю манифест раскладки…';
    setHtml(host, `<div class="pb-scenes-empty">${ic('alertTriangle')}<span>${esc(msg)}</span></div>`, 'scenes');
    return;
  }
  const active = activeSceneIndex();
  const html = list.map((name, idx) => {
    let count = 0;
    state.membership.forEach(set => { if (set.has(idx)) count++; });
    const on = idx === active;
    return `
<button class="pb-scene${on ? ' is-active' : ''}" type="button" data-pb-scene="${idx}" aria-pressed="${on}" title="${esc(name)}">
  <span class="pb-scene-glyph">${esc(sceneGlyph(name))}</span>
  <span class="pb-scene-body">
    <span class="pb-scene-name">${esc(shortScene(name))}</span>
    <span class="pb-scene-meta">${count} виджетов${on ? ' · в эфире' : ''}</span>
  </span>
  ${on ? '<span class="pb-scene-live"></span>' : ''}
</button>`;
  }).join('');
  setHtml(host, html, 'scenes');
}

function sceneDots(row) {
  const list = scenes();
  if (!list.length) return '<span class="pb-dots pb-dots-none">—</span>';
  const set = state.membership.get(row.id) || new Set();
  const active = activeSceneIndex();
  const dots = list.map((name, idx) => {
    const on = set.has(idx);
    const cls = `pb-dot${on ? ' is-on' : ''}${idx === active ? ' is-active' : ''}`;
    return `<i class="${cls}" title="${esc(shortScene(name))}${on ? ' — виджет на сцене' : ' — виджета нет'}"></i>`;
  }).join('');
  return `<span class="pb-dots">${dots}</span>`;
}

function rowHtml(row, maxLoad) {
  const bad = mismatchOf(row);
  const exp = expectedAwake(row.id);
  const stale = row.age > state.staleAt * 1000;
  const alarm = (row.anims || 0) >= state.animAlarm;
  const load = row.load === null ? null : row.load;
  const ratio = load === null ? 0 : clamp(load / Math.max(1, maxLoad), 0, 1);
  const total = row.animsTotal === null ? null : row.animsTotal;
  const animTitle = total === null
    ? 'крутящихся анимаций'
    : `крутится ${dash(row.anims)} из ${total} объявленных`;
  const statusCls = bad ? 'is-bad' : (row.asleep ? 'is-sleep' : 'is-live');
  const statusText = bad ? 'РАСХОЖДЕНИЕ' : (row.asleep ? 'СПИТ' : 'АКТИВЕН');
  const statusTitle = bad
    ? `По манифесту виджет должен ${exp ? 'бодрствовать' : 'спать'} на активной сцене, а он ${row.asleep ? 'спит' : 'активен'}`
    : (row.asleep ? 'Вне активной сцены: CSS-анимации на паузе' : 'На активной сцене');

  return `
<div class="pb-row${row.asleep ? ' is-sleeping' : ''}${bad ? ' is-bad' : ''}${stale ? ' is-stale' : ''}${alarm ? ' is-alarm' : ''}" data-pb-row="${esc(row.key)}" role="button" tabindex="0" title="Открыть карточку виджета">
  <span class="pb-name">${esc(row.id)}<em>${esc(row.source)}</em></span>
  <span class="pb-status ${statusCls}" title="${esc(statusTitle)}">${statusText}</span>
  ${sceneDots(row)}
  <span class="pb-bar"><i style="transform:scaleX(${ratio.toFixed(3)})"></i></span>
  <span class="pb-num pb-load">${load === null ? '—' : n1(load)}</span>
  <span class="pb-num pb-anim${alarm ? ' is-warn' : ''}${(row.anims || 0) > 0 ? ' is-on' : ''}" title="${esc(animTitle)}">${dash(row.anims)}<em>${total === null ? '' : '/' + total}</em></span>
  <span class="pb-num pb-dom${(row.nodes || 0) >= 1000 ? ' is-warn' : ''}">${dash(row.nodes)}</span>
  <span class="pb-num pb-heap">${row.heapMb === null ? '—' : n1(row.heapMb)}</span>
  <span class="pb-more">${ic('chevronDown')}</span>
</div>`;
}

function renderTable() {
  const host = state.root.querySelector('#pb-tbody');
  const empty = state.root.querySelector('#pb-empty');
  if (!host) return;
  const list = visibleRows();
  const maxLoad = state.rows.reduce((m, r) => Math.max(m, r.load || 0), 1);

  if (empty) {
    empty.classList.toggle('is-hidden', list.length > 0);
    if (!list.length) {
      const msg = state.rows.length === 0
        ? 'Ни один виджет ещё не прислал зонд. Откройте OBS со сценами пака.'
        : 'Под текущий фильтр не попал ни один виджет. Сбросьте поиск или фильтр.';
      setHtml(empty, `${ic('search')}<span>${esc(msg)}</span>`, 'empty');
    }
  }

  let html = '';
  if (state.group) {
    const groups = [
      { id: 'bad', label: 'Расхождения с манифестом', rows: list.filter(mismatchOf) },
      { id: 'awake', label: 'На активной сцене', rows: list.filter(r => !mismatchOf(r) && !r.asleep) },
      { id: 'asleep', label: 'Вне сцены · анимации на паузе', rows: list.filter(r => !mismatchOf(r) && r.asleep) }
    ];
    for (const g of groups) {
      if (!g.rows.length) continue;
      html += `<div class="pb-group pb-group-${g.id}"><span>${esc(g.label)}</span><em>${g.rows.length}</em></div>`;
      html += g.rows.map(r => rowHtml(r, maxLoad)).join('');
    }
  } else {
    html = list.map(r => rowHtml(r, maxLoad)).join('');
  }
  setHtml(host, html, 'table');
}

function renderFoot(t) {
  const host = state.root.querySelector('#pb-foot');
  if (!host) return;
  const cells = [
    { k: 'Виджетов', v: int(t.total), c: '' },
    { k: 'Активны', v: int(t.awake), c: 'is-live' },
    { k: 'Спят', v: int(t.asleep), c: 'is-sleep' },
    { k: 'Анимаций крутится', v: int(t.anims), c: 'is-anim' },
    { k: 'Объявлено', v: int(t.animsTotal), c: '' },
    { k: 'DOM всего', v: int(t.nodes), c: 'is-dom' },
    { k: 'Heap всего', v: `${n1(t.heapMb)} МБ`, c: 'is-heap' },
    { k: 'Макс. нагрузка', v: t.loadKnown ? `${n1(t.loadMax)}%` : '—', c: 'is-load' },
    { k: 'Устаревших', v: int(t.stale), c: t.stale ? 'is-warn' : '' },
    { k: 'Тревог по анимациям', v: int(t.alarm), c: t.alarm ? 'is-warn' : '' }
  ];
  const html = cells.map(c => `
<span class="pb-stat ${c.c}">
  <span class="pb-stat-v">${esc(c.v)}</span>
  <span class="pb-stat-k">${esc(c.k)}</span>
</span>`).join('');
  setHtml(host, html, 'foot');
}

function renderMatrix() {
  const host = state.root.querySelector('#pb-matrix');
  const note = state.root.querySelector('#pb-matrixnote');
  if (!host) return;
  const list = scenes();
  if (!list.length) {
    setHtml(host, '', 'matrix');
    if (note) note.textContent = 'Нужен data/pack-manifest.json';
    return;
  }
  const sel = state.matrixScene === null ? activeSceneIndex() : state.matrixScene;
  const active = activeSceneIndex();
  const ids = [...state.membership.keys()].sort((a, b) => a.localeCompare(b, 'ru'));
  const byId = new Map(state.rows.map(r => [r.id, r]));

  if (note) {
    const text = sel >= 0
      ? `Колонка «${shortScene(list[sel])}» выбрана для сверки${sel === active ? ' · она же в эфире' : ' · в эфире другая сцена'}`
      : 'Выберите сцену выше';
    if (note.textContent !== text) note.textContent = text;
  }

  const head = `
<div class="pb-mrow pb-mrow-head">
  <span class="pb-mname">Виджет</span>
  ${list.map((n, i) => `<span class="pb-mcell${i === sel ? ' is-sel' : ''}${i === active ? ' is-active' : ''}">${esc(shortScene(n))}</span>`).join('')}
  <span class="pb-mstate">Сейчас</span>
</div>`;

  const body = ids.map(id => {
    const set = state.membership.get(id) || new Set();
    const row = byId.get(id);
    const cells = list.map((n, i) => {
      const on = set.has(i);
      let mark = on ? '●' : '·';
      let cls = `pb-mcell${on ? ' is-on' : ''}${i === sel ? ' is-sel' : ''}${i === active ? ' is-active' : ''}`;
      if (i === sel && row) {
        const shouldBe = on;
        const isAwake = !row.asleep;
        const ok = shouldBe === isAwake;
        cls += ok ? ' is-ok' : ' is-bad';
        mark = ok ? '✓' : '✕';
      }
      return `<span class="${cls}" title="${esc(shortScene(n))}: ${on ? 'виджет на сцене' : 'виджета нет'}">${mark}</span>`;
    }).join('');
    const stateCls = !row ? 'is-none' : (row.asleep ? 'is-sleep' : 'is-live');
    const stateTxt = !row ? 'нет зонда' : (row.asleep ? 'СПИТ' : 'АКТИВЕН');
    return `
<div class="pb-mrow" data-pb-mrow="${esc(id)}">
  <span class="pb-mname">${esc(id)}</span>
  ${cells}
  <span class="pb-mstate ${stateCls}">${stateTxt}</span>
</div>`;
  }).join('');

  setHtml(host, head + body, 'matrix');
}

/* ---------------------------------------------------------------- карточка */
function sparkline(values, color) {
  const vals = values.filter(v => v !== null && v !== undefined);
  if (vals.length < 2) return '<div class="pb-spark-empty">Недостаточно истории</div>';
  const w = 320, h = 54, pad = 3;
  const max = Math.max(1, ...vals);
  const step = (w - pad * 2) / Math.max(1, vals.length - 1);
  const pts = vals.map((v, i) => {
    const x = pad + i * step;
    const y = h - pad - (v / max) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `${pad},${h - pad} ${pts.join(' ')} ${(w - pad).toFixed(1)},${h - pad}`;
  return `
<svg class="pb-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
  <polygon points="${area}" fill="${color}" opacity="0.14"/>
  <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
</svg>`;
}

function renderDrawer() {
  const host = state.root.querySelector('#pb-drawer');
  const scrim = state.root.querySelector('#pb-scrim');
  if (!host) return;
  const row = state.rows.find(r => r.key === state.drawerKey);
  const open = Boolean(row);
  host.classList.toggle('is-hidden', !open);
  if (scrim) scrim.classList.toggle('is-hidden', !open);
  if (!open) { state.drawerKey = null; return; }

  const hist = (state.probeHistory ? state.probeHistory(row.key) : []) || [];
  const bad = mismatchOf(row);
  const exp = expectedAwake(row.id);
  const list = scenes();
  const set = state.membership.get(row.id) || new Set();
  const chips = list.length
    ? list.map((n, i) => `<span class="pb-tag${set.has(i) ? ' is-on' : ''}">${esc(sceneGlyph(n))} ${esc(shortScene(n))}</span>`).join('')
    : '<span class="pb-tag">манифест недоступен</span>';

  const verdict = exp === null
    ? { cls: 'is-idle', text: 'Проверка недоступна: сцена или манифест неизвестны.' }
    : bad
      ? { cls: 'is-bad', text: `Расхождение: по раскладке виджет должен ${exp ? 'бодрствовать' : 'спать'}, а он ${row.asleep ? 'спит' : 'активен'}.` }
      : { cls: 'is-ok', text: `Совпадает с раскладкой: виджет ${row.asleep ? 'вне сцены и спит' : 'на сцене и активен'}.` };

  const metrics = [
    { k: 'Нагрузка main-thread', v: row.load === null ? '—' : `${n1(row.load)}%` },
    { k: 'Longtask за окно', v: dash(row.tasks) },
    { k: 'Самая长ая задача', v: row.maxTask === null ? '—' : `${row.maxTask} мс` },
    { k: 'Анимаций крутится', v: dash(row.anims) },
    { k: 'Анимаций объявлено', v: dash(row.animsTotal) },
    { k: 'DOM-узлов', v: dash(row.nodes) },
    { k: 'JS Heap', v: row.heapMb === null ? '—' : `${n1(row.heapMb)} МБ` },
    { k: 'Окно зонда', v: row.win === null || row.win === undefined ? '—' : `${row.win} мс` },
    { k: 'Вкладка скрыта', v: row.hidden ? 'да' : 'нет' },
    { k: 'Сигнал получен', v: `${fmtAgo(row.age)} назад` }
  ].map(m => `<div class="pb-kv"><span>${esc(m.k)}</span><b>${esc(m.v)}</b></div>`).join('');

  const raw = {
    id: row.id, source: row.source, asleep: row.asleep,
    load: row.load, tasks: row.tasks, maxTask: row.maxTask,
    anims: row.anims, animsTotal: row.animsTotal,
    nodes: row.nodes, heapMb: row.heapMb, hidden: row.hidden,
    win: row.win, ts: row.ts,
    scene: state.scene, expectedAwake: exp, mismatch: bad
  };

  const html = `
<header class="pb-dhead">
  <div>
    <div class="pb-dtitle">${esc(row.id)}<em>${esc(row.source)}</em></div>
    <div class="pb-dsub">${row.asleep ? 'Вне активной сцены' : 'На активной сцене'} · ${fmtAgo(row.age)} назад</div>
  </div>
  <button class="pb-icon-btn" type="button" data-pb-act="close-drawer" title="Закрыть" aria-label="Закрыть карточку">${ic('close')}</button>
</header>
<div class="pb-dbody">
  <div class="pb-dverdict ${verdict.cls}">${ic(verdict.cls === 'is-ok' ? 'check' : 'alertTriangle')}<span>${esc(verdict.text)}</span></div>

  <div class="pb-dsection">
    <div class="pb-dlabel">Сцены по раскладке</div>
    <div class="pb-tags">${chips}</div>
  </div>

  <div class="pb-dsection">
    <div class="pb-dlabel">Анимации · история</div>
    ${sparkline(hist.map(h => h.anims), '#b6ff3d')}
  </div>

  <div class="pb-dsection">
    <div class="pb-dlabel">JS Heap · история</div>
    ${sparkline(hist.map(h => h.heapMb), '#a78bfa')}
  </div>

  <div class="pb-dsection">
    <div class="pb-dlabel">Метрики</div>
    <div class="pb-kvs">${metrics}</div>
  </div>

  <div class="pb-dsection">
    <button class="pb-btn pb-btn-wide" type="button" data-pb-act="toggle-json">${ic('terminal')} ${state.drawerJson ? 'Скрыть' : 'Показать'} сырой кадр</button>
    ${state.drawerJson ? `<pre class="pb-json">${esc(JSON.stringify(raw, null, 2))}</pre>` : ''}
  </div>

  <div class="pb-dactions">
    <button class="pb-btn" type="button" data-pb-act="copy-row">${ic('copy')} Копировать</button>
    <button class="pb-btn pb-btn-accent" type="button" data-pb-act="export-row">${ic('download')} Скачать</button>
  </div>
</div>`;
  setHtml(host, html, 'drawer');
}

function renderViews() {
  const host = state.root.querySelector('#pb-views');
  if (!host) return;
  if (!state.views.length) { setHtml(host, '', 'views'); return; }
  const html = `<span class="pb-views-label">Виды</span>` + state.views.map((v, i) => `
<span class="pb-view">
  <button class="pb-view-btn" type="button" data-pb-view="${i}" title="Применить вид">${esc(v.name)}</button>
  <button class="pb-view-del" type="button" data-pb-view-del="${i}" title="Удалить вид" aria-label="Удалить вид">${ic('close')}</button>
</span>`).join('');
  setHtml(host, html, 'views');
}

function syncControls() {
  const r = state.root;
  const q = r.querySelector('#pb-q');
  if (q && document.activeElement !== q && q.value !== state.q) q.value = state.q;
  const sort = r.querySelector('#pb-sort');
  if (sort && sort.value !== state.sort) sort.value = state.sort;
  const dir = r.querySelector('#pb-dir');
  if (dir) {
    dir.innerHTML = state.dir === 'asc' ? ic('chevronUp') : ic('chevronDown');
    dir.title = state.dir === 'asc' ? 'По возрастанию' : 'По убыванию';
  }
  r.querySelectorAll('[data-pb-filter]').forEach(b => {
    const on = b.getAttribute('data-pb-filter') === state.filter;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  [['#pb-group', 'group'], ['#pb-dense', 'dense'], ['#pb-showsleep', 'showSleep']].forEach(([sel, key]) => {
    const el = r.querySelector(sel);
    if (el && el.checked !== Boolean(state[key])) el.checked = Boolean(state[key]);
  });
  const stale = r.querySelector('#pb-stale');
  if (stale && document.activeElement !== stale && stale.value !== String(state.staleAt)) stale.value = String(state.staleAt);
  const alarm = r.querySelector('#pb-alarm');
  if (alarm && document.activeElement !== alarm && alarm.value !== String(state.animAlarm)) alarm.value = String(state.animAlarm);
  setText('pb-stale-val', `${state.staleAt} с`);
  setText('pb-alarm-val', String(state.animAlarm));
  const shell = r.querySelector('#pb-shell');
  if (shell) shell.classList.toggle('is-dense', state.dense);
}

function render() {
  if (!state.root || !state.root.isConnected) return;
  const t = totals();
  renderHead(t);
  renderScenes();
  syncControls();
  renderViews();
  renderTable();
  renderFoot(t);
  renderMatrix();
  renderDrawer();
}

/* ----------------------------------------------------------------- сервис */
function toast(text, tone = 'info') {
  const el = state.root && state.root.querySelector('#pb-toast');
  if (!el) return;
  el.className = `pb-toast is-${tone}`;
  el.innerHTML = `${ic(tone === 'bad' ? 'alertTriangle' : 'check')}<span>${esc(text)}</span>`;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    const e2 = state.root && state.root.querySelector('#pb-toast');
    if (e2) e2.classList.add('is-hidden');
    state.toastTimer = null;
  }, TOAST_MS);
}

function readViews() {
  try {
    const raw = localStorage.getItem(VIEWS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.slice(0, VIEWS_MAX) : [];
  } catch (e) { return []; }
}

function writeViews() {
  try { localStorage.setItem(VIEWS_KEY, JSON.stringify(state.views.slice(0, VIEWS_MAX))); }
  catch (e) { /* переполнение — не критично */ }
}

function snapshotView() {
  return {
    q: state.q, filter: state.filter, sort: state.sort, dir: state.dir,
    group: state.group, dense: state.dense, showSleep: state.showSleep,
    staleAt: state.staleAt, animAlarm: state.animAlarm
  };
}

function applyView(v) {
  Object.assign(state, {
    q: String(v.q ?? ''), filter: FILTERS.some(f => f.id === v.filter) ? v.filter : 'all',
    sort: SORTS.some(s => s.id === v.sort) ? v.sort : 'load',
    dir: v.dir === 'asc' ? 'asc' : 'desc',
    group: v.group !== false, dense: Boolean(v.dense), showSleep: v.showSleep !== false,
    staleAt: clamp(Number(v.staleAt) || 15, 5, 30),
    animAlarm: clamp(Number(v.animAlarm) || 60, 10, 200)
  });
  state.sig = {};
  render();
}

function showUndo(prev) {
  state.undo = prev;
  const el = state.root.querySelector('#pb-undo');
  if (el) {
    el.classList.remove('is-hidden');
    el.innerHTML = `${ic('history')}<span>Вид сброшен к настройкам по умолчанию.</span><button class="pb-btn pb-btn-sm" type="button" data-pb-act="undo">Вернуть</button>`;
  }
  if (state.undoTimer) clearTimeout(state.undoTimer);
  state.undoTimer = setTimeout(hideUndo, UNDO_MS);
}

function hideUndo() {
  state.undo = null;
  if (state.undoTimer) { clearTimeout(state.undoTimer); state.undoTimer = null; }
  const el = state.root && state.root.querySelector('#pb-undo');
  if (el) el.classList.add('is-hidden');
}

function reportText() {
  const t = totals();
  const lines = [
    'STREAM PACK — ЗОНД ВИДЖЕТОВ',
    `Дата: ${new Date().toLocaleString('ru-RU')}`,
    `Активная сцена: ${state.scene || 'неизвестна'}${state.sceneLayers ? ' (слои)' : ''}`,
    `Вердикт сна: ${state.manifestState !== 'ready' ? 'манифест недоступен' : (!state.sceneOk ? 'сцена неизвестна' : (t.bad ? t.bad + ' расхождений' : 'корректен'))}`,
    `Виджетов: ${t.total} · активны ${t.awake} · спят ${t.asleep} · устаревших ${t.stale}`,
    `Анимаций крутится: ${t.anims} (объявлено ${t.animsTotal})`,
    `DOM всего: ${t.nodes} · Heap всего: ${n1(t.heapMb)} МБ`,
    `Макс. нагрузка main-thread: ${t.loadKnown ? n1(t.loadMax) + '%' : '—'}`,
    '',
    'ВИДЖЕТ            СТАТУС        АНИМ      DOM     HEAP    СЦЕНЫ'
  ];
  const list = scenes();
  for (const r of state.rows) {
    const set = state.membership.get(r.id) || new Set();
    const marks = list.length ? list.map((n, i) => set.has(i) ? '■' : '□').join('') : '—';
    const st = mismatchOf(r) ? 'РАСХОЖДЕНИЕ' : (r.asleep ? 'СПИТ' : 'АКТИВЕН');
    lines.push(
      r.id.padEnd(18) + st.padEnd(14) +
      String(`${r.anims ?? '—'}/${r.animsTotal ?? '—'}`).padEnd(10) +
      String(r.nodes ?? '—').padEnd(8) +
      String(r.heapMb === null ? '—' : n1(r.heapMb)).padEnd(8) + marks
    );
  }
  return lines.join('\n');
}

function download(name, text, mime) {
  try {
    const blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch (e) { return false; }
}

function exportAll() {
  const payload = {
    ts: Date.now(),
    scene: { name: state.scene, ok: state.sceneOk, layers: state.sceneLayers, widgets: state.sceneWidgets },
    totals: totals(),
    view: snapshotView(),
    probes: state.rows.map(r => ({
      id: r.id, source: r.source, asleep: r.asleep,
      load: r.load, tasks: r.tasks, maxTask: r.maxTask,
      anims: r.anims, animsTotal: r.animsTotal, nodes: r.nodes,
      heapMb: r.heapMb, hidden: r.hidden, ageMs: r.age,
      expectedAwake: expectedAwake(r.id), mismatch: mismatchOf(r),
      scenes: [...(state.membership.get(r.id) || [])].map(i => scenes()[i]).filter(Boolean)
    }))
  };
  const ok = download(`probe-${Date.now()}.json`, JSON.stringify(payload, null, 2));
  toast(ok ? 'Снимок сохранён в JSON.' : 'Браузер не отдал файл.', ok ? 'ok' : 'bad');
}

/* -------------------------------------------------------------- события */
function onClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;

  const sceneBtn = t.closest('[data-pb-scene]');
  if (sceneBtn) {
    e.preventDefault();
    state.matrixScene = Number(sceneBtn.getAttribute('data-pb-scene'));
    state.sig.matrix = null;
    renderMatrix();
    return;
  }

  const filterBtn = t.closest('[data-pb-filter]');
  if (filterBtn) {
    e.preventDefault();
    state.filter = filterBtn.getAttribute('data-pb-filter');
    render();
    return;
  }

  const viewBtn = t.closest('[data-pb-view]');
  if (viewBtn) {
    e.preventDefault();
    const v = state.views[Number(viewBtn.getAttribute('data-pb-view'))];
    if (v) { applyView(v); toast(`Вид «${v.name}» применён.`); }
    return;
  }

  const viewDel = t.closest('[data-pb-view-del]');
  if (viewDel) {
    e.preventDefault();
    const i = Number(viewDel.getAttribute('data-pb-view-del'));
    const gone = state.views.splice(i, 1)[0];
    writeViews(); state.sig.views = null; renderViews();
    if (gone) toast(`Вид «${gone.name}» удалён.`);
    return;
  }

  const row = t.closest('[data-pb-row]');
  if (row) {
    e.preventDefault();
    state.drawerKey = row.getAttribute('data-pb-row');
    state.drawerJson = false;
    state.sig.drawer = null;
    renderDrawer();
    return;
  }

  const act = t.closest('[data-pb-act]');
  if (!act) return;
  const name = act.getAttribute('data-pb-act');
  e.preventDefault();

  if (name === 'clear-q') { state.q = ''; render(); return; }
  if (name === 'dir') { state.dir = state.dir === 'asc' ? 'desc' : 'asc'; render(); return; }
  if (name === 'reset') { const prev = snapshotView(); applyView(DEFAULTS); showUndo(prev); return; }
  if (name === 'undo') { const prev = state.undo; hideUndo(); if (prev) { applyView(prev); toast('Вид восстановлен.'); } return; }
  if (name === 'save') {
    if (state.views.length >= VIEWS_MAX) { toast(`Максимум ${VIEWS_MAX} вида. Удалите один.`, 'bad'); return; }
    const label = `${FILTERS.find(f => f.id === state.filter).label} · ${SORTS.find(s => s.id === state.sort).label}`;
    state.views.push({ name: label, ...snapshotView() });
    writeViews(); state.sig.views = null; renderViews();
    toast('Вид сохранён.');
    return;
  }
  if (name === 'copy') {
    copyText(reportText()).then(ok => toast(ok ? 'Отчёт скопирован.' : 'Не удалось скопировать.', ok ? 'ok' : 'bad'));
    return;
  }
  if (name === 'export') { exportAll(); return; }
  if (name === 'close-drawer') { state.drawerKey = null; state.sig.drawer = null; renderDrawer(); return; }
  if (name === 'toggle-json') { state.drawerJson = !state.drawerJson; state.sig.drawer = null; renderDrawer(); return; }
  if (name === 'copy-row') {
    const r = state.rows.find(x => x.key === state.drawerKey);
    if (r) copyText(JSON.stringify(r, null, 2)).then(ok => toast(ok ? 'Кадр скопирован.' : 'Не удалось скопировать.', ok ? 'ok' : 'bad'));
    return;
  }
  if (name === 'export-row') {
    const r = state.rows.find(x => x.key === state.drawerKey);
    if (r) {
      const ok = download(`probe-${r.id}.json`, JSON.stringify(r, null, 2));
      toast(ok ? 'Кадр сохранён.' : 'Браузер не отдал файл.', ok ? 'ok' : 'bad');
    }
    return;
  }
}

function onInput(e) {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === 'pb-q') { state.q = t.value; render(); return; }
  if (t.id === 'pb-stale') { state.staleAt = clamp(Number(t.value) || 15, 5, 30); render(); return; }
  if (t.id === 'pb-alarm') { state.animAlarm = clamp(Number(t.value) || 60, 10, 200); render(); return; }
}

function onChange(e) {
  const t = e.target;
  if (!t || !t.id) return;
  if (t.id === 'pb-sort') { state.sort = t.value; render(); return; }
  if (t.id === 'pb-group') { state.group = t.checked; state.sig.table = null; render(); return; }
  if (t.id === 'pb-dense') { state.dense = t.checked; state.sig.table = null; render(); return; }
  if (t.id === 'pb-showsleep') { state.showSleep = t.checked; render(); return; }
}

function onKey(e) {
  const t = e.target;
  if (e.key === 'Escape' && state.drawerKey) {
    e.preventDefault();
    state.drawerKey = null; state.sig.drawer = null; renderDrawer();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && t && t.closest) {
    const row = t.closest('[data-pb-row]');
    if (row) {
      e.preventDefault();
      state.drawerKey = row.getAttribute('data-pb-row');
      state.drawerJson = false;
      state.sig.drawer = null;
      renderDrawer();
    }
  }
}

/* ------------------------------------------------------------- монтирование */
function bind(root) {
  state.root = root;
  state.bound = true;
  state.sig = {};
  state.views = readViews();
  root.innerHTML = skeleton();
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKey);
  bindScene();
  loadManifest();
}

/**
* Точка входа из dom.renderProbes. Идемпотентна: повторный вызов обновляет
* данные и перерисовывает динамические части, не пересоздавая контролы.
* @param {Array} rows все свежие пробы
* @param {boolean|null} supported поддержка longtask
* @param {Function} historyOf доступ к истории виджета
*/
export function renderProbePanel(rows, supported, historyOf) {
  const root = document.getElementById('pf-probe-root');
  if (!root) return;
  if (state.root !== root || !root.querySelector('#pb-shell')) bind(root);
  state.rows = Array.isArray(rows) ? rows : [];
  state.supported = supported;
  state.probeHistory = typeof historyOf === 'function' ? historyOf : null;
  if (state.drawerKey && !state.rows.some(r => r.key === state.drawerKey)) {
    state.drawerKey = null;
    state.sig.drawer = null;
  }
  render();
}