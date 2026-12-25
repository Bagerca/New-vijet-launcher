// ФАЙЛ: js/views/perf/probe/template.js
/* ФАЙЛ: js/views/perf/probe/template.js — v1
* РАЗМЕТКА ПАНЕЛИ ЗОНДА. Читает состояние и модель, возвращает HTML-строки.
* DOM не трогает.
*/
import { FILTERS, SORTS } from './constants.js';
import { state } from './state.js';
import { ic, esc, n1, int } from '../format.js';
import {
clamp, dashInt, fmtAgo, shortScene, sceneGlyph,
scenes, activeSceneIndex, expectedAwake, mismatchOf
} from './model.js';
export function skeleton() {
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
export function scenesEmptyHtml(msg) {
return `<div class="pb-scenes-empty">${ic('alertTriangle')}<span>${esc(msg)}</span></div>`;
}
export function sceneButtonHtml(name, idx, count, on) {
return `
<button class="pb-scene${on ? ' is-active' : ''}" type="button" data-pb-scene="${idx}" aria-pressed="${on}" title="${esc(name)}">
<span class="pb-scene-glyph">${esc(sceneGlyph(name))}</span>
<span class="pb-scene-body">
<span class="pb-scene-name">${esc(shortScene(name))}</span>
<span class="pb-scene-meta">${count} виджетов${on ? ' · в эфире' : ''}</span>
</span>
${on ? '<span class="pb-scene-live"></span>' : ''}
</button>`;
}
export function sceneDots(row) {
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
export function rowHtml(row, maxLoad) {
const bad = mismatchOf(row);
const exp = expectedAwake(row.id);
const stale = row.age > state.staleAt * 1000;
const alarm = (row.anims || 0) >= state.animAlarm;
const load = row.load === null ? null : row.load;
const ratio = load === null ? 0 : clamp(load / Math.max(1, maxLoad), 0, 1);
const total = row.animsTotal === null ? null : row.animsTotal;
const animTitle = total === null
? 'крутящихся анимаций'
: `крутится ${dashInt(row.anims)} из ${total} объявленных`;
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
<span class="pb-num pb-anim${alarm ? ' is-warn' : ''}${(row.anims || 0) > 0 ? ' is-on' : ''}" title="${esc(animTitle)}">${dashInt(row.anims)}<em>${total === null ? '' : '/' + total}</em></span>
<span class="pb-num pb-dom${(row.nodes || 0) >= 1000 ? ' is-warn' : ''}">${dashInt(row.nodes)}</span>
<span class="pb-num pb-heap">${row.heapMb === null ? '—' : n1(row.heapMb)}</span>
<span class="pb-more">${ic('chevronDown')}</span>
</div>`;
}
export function tableHtml(list, maxLoad) {
if (!state.group) return list.map(r => rowHtml(r, maxLoad)).join('');
const groups = [
{ id: 'bad', label: 'Расхождения с манифестом', rows: list.filter(mismatchOf) },
{ id: 'awake', label: 'На активной сцене', rows: list.filter(r => !mismatchOf(r) && !r.asleep) },
{ id: 'asleep', label: 'Вне сцены · анимации на паузе', rows: list.filter(r => !mismatchOf(r) && r.asleep) }
];
let html = '';
for (const g of groups) {
if (!g.rows.length) continue;
html += `<div class="pb-group pb-group-${g.id}"><span>${esc(g.label)}</span><em>${g.rows.length}</em></div>`;
html += g.rows.map(r => rowHtml(r, maxLoad)).join('');
}
return html;
}
export function emptyHtml(msg) {
return `${ic('search')}<span>${esc(msg)}</span>`;
}
export function footHtml(t) {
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
return cells.map(c => `
<span class="pb-stat ${c.c}">
<span class="pb-stat-v">${esc(c.v)}</span>
<span class="pb-stat-k">${esc(c.k)}</span>
</span>`).join('');
}
export function matrixView() {
const list = scenes();
if (!list.length) return { html: '', note: 'Нужен data/pack-manifest.json' };
const sel = state.matrixScene === null ? activeSceneIndex() : state.matrixScene;
const active = activeSceneIndex();
const ids = [...state.membership.keys()].sort((a, b) => a.localeCompare(b, 'ru'));
const byId = new Map(state.rows.map(r => [r.id, r]));
const note = sel >= 0
? `Колонка «${shortScene(list[sel])}» выбрана для сверки${sel === active ? ' · она же в эфире' : ' · в эфире другая сцена'}`
: 'Выберите сцену выше';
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
return { html: head + body, note };
}
export function sparkline(values, color) {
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
export function drawerHtml(row) {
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
{ k: 'Longtask за окно', v: dashInt(row.tasks) },
{ k: 'Самая длинная задача', v: row.maxTask === null ? '—' : `${row.maxTask} мс` },
{ k: 'Анимаций крутится', v: dashInt(row.anims) },
{ k: 'Анимаций объявлено', v: dashInt(row.animsTotal) },
{ k: 'DOM-узлов', v: dashInt(row.nodes) },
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
return `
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
}
export function viewsHtml() {
if (!state.views.length) return '';
return `<span class="pb-views-label">Виды</span>` + state.views.map((v, i) => `
<span class="pb-view">
<button class="pb-view-btn" type="button" data-pb-view="${i}" title="Применить вид">${esc(v.name)}</button>
<button class="pb-view-del" type="button" data-pb-view-del="${i}" title="Удалить вид" aria-label="Удалить вид">${ic('close')}</button>
</span>`).join('');
}
export function undoHtml() {
return `${ic('history')}<span>Вид сброшен к настройкам по умолчанию.</span><button class="pb-btn pb-btn-sm" type="button" data-pb-act="undo">Вернуть</button>`;
}
export function toastHtml(text, tone) {
return `${ic(tone === 'bad' ? 'alertTriangle' : 'check')}<span>${esc(text)}</span>`;
}