// ФАЙЛ: js/views/perf/template.js
/* ФАЙЛ: js/views/perf/template.js — v1
* ЧИСТАЯ РАЗМЕТКА ЭКРАНА. Возвращает HTML-строку, ничего не монтирует.
* Стили — css/views/perf.css (префикс pf-), токены — css/variables.css.
*/
import { DURATIONS, DEFAULT_DURATION, BARS } from './constants.js';
import { ic, esc } from './format.js';

function tile(o) {
  return `
<div class="pf-tile is-${o.tone || 'info'}" data-pf-tile="${o.id}">
<span class="pf-tile-ic">${ic(o.icon)}</span>
<span class="pf-tile-body">
<span class="pf-tile-label">${esc(o.label)}</span>
<span class="pf-tile-value" id="pf-v-${o.id}">—</span>
<span class="pf-tile-sub" id="pf-s-${o.id}">${esc(o.sub || '')}</span>
</span>
</div>`;
}

function barsHtml() {
  let out = '';
  for (let i = 0; i < BARS; i++) {
    out += `<span class="pf-bar"><i class="pf-bar-out"></i><i class="pf-bar-in"></i></span>`;
  }
  return out;
}

export function renderScreen() {
  const durations = DURATIONS.map(d => `
<button class="pf-seg-btn ${d === DEFAULT_DURATION ? 'is-active' : ''}" type="button" data-pf-dur="${d}" aria-pressed="${d === DEFAULT_DURATION}">${d} с</button>`).join('');

  return `
<div class="pf-root" id="pf-root">
<header class="view-header">
<h1 class="view-title">${ic('flask')} Производительность</h1>
<p class="view-subtitle">Замер нагрузки шины, бэкенда и самих виджетов. Инструмент наблюдает — ничего не меняет.</p>
</header>

<section class="pf-card">
<div class="pf-toolbar">
<span class="pf-live" id="pf-live"><span class="pf-live-dot"></span><span id="pf-live-text">Подключение…</span></span>
<div class="pf-seg" role="group" aria-label="Длительность замера">${durations}</div>
<button class="pf-btn pf-btn-primary" type="button" id="pf-measure">${ic('play')} <span id="pf-measure-label">Замер ${DEFAULT_DURATION} с</span></button>
<button class="pf-btn pf-btn-ghost" type="button" id="pf-reset" title="Обнулить счётчики шины на сервере">${ic('sync')} Сбросить счётчики</button>
<button class="pf-btn pf-btn-ghost" type="button" id="pf-copy" title="Скопировать текущий срез текстом">${ic('copy')} Копировать срез</button>
</div>
<div class="pf-hint" id="pf-hint">Откройте OBS со сценами пака и дайте стриму поработать минуту — цифры устоятся.</div>
<div class="pf-progress is-hidden" id="pf-progress">
<div class="pf-progress-track"><div class="pf-progress-fill" id="pf-progress-fill"></div></div>
<span class="pf-progress-text" id="pf-progress-text">Замер…</span>
</div>
</section>

<div class="pf-tiles">
${tile({ id: 'in', icon: 'download', label: 'Входящие кадры', sub: 'сообщений в секунду', tone: 'info' })}
${tile({ id: 'out', icon: 'queue', label: 'Исходящие доставки', sub: 'пробуждений CEF в секунду', tone: 'hot' })}
${tile({ id: 'amp', icon: 'alertTriangle', label: 'Усиление шины', sub: 'доставок на одно действие', tone: 'warn' })}
${tile({ id: 'cpu', icon: 'monitor', label: 'CPU бэкенда', sub: 'доля одного ядра', tone: 'ok' })}
${tile({ id: 'rss', icon: 'box', label: 'Память бэкенда', sub: 'RSS процесса', tone: 'info' })}
${tile({ id: 'clients', icon: 'obs', label: 'Клиенты шины', sub: 'процессов на связи', tone: 'info' })}
</div>

<section class="pf-card">
<header class="pf-card-head">
<h3 class="pf-card-title">${ic('history')} Нагрузка по секундам</h3>
<span class="pf-legend">
<span class="pf-legend-item is-out"><i></i>доставки</span>
<span class="pf-legend-item is-in"><i></i>входящие</span>
<span class="pf-scale" id="pf-scale">макс: —</span>
</span>
</header>
<div class="pf-chart" id="pf-chart">${barsHtml()}</div>
<p class="pf-note">Каждый столбик — одна секунда. Высокий розовый при низком зелёном = одно сообщение будит все процессы OBS. Это и есть постоянный теплопакет.</p>
</section>

<div class="pf-grid">
<section class="pf-card">
<header class="pf-card-head"><h3 class="pf-card-title">${ic('terminal')} Топ действий шины</h3><span class="pf-badge" id="pf-act-total">0</span></header>
<div class="pf-table" id="pf-actions"></div>
<div class="pf-empty" id="pf-actions-empty">Данных пока нет.</div>
<p class="pf-note">Кто чаще отправляет команды и телеметрию на сервер.</p>
</section>
<section class="pf-card">
<header class="pf-card-head"><h3 class="pf-card-title">${ic('queue')} Стоимость доставок</h3><span class="pf-badge" id="pf-cost-total">0</span></header>
<div class="pf-table" id="pf-cost"></div>
<div class="pf-empty" id="pf-cost-empty">Данных пока нет.</div>
<p class="pf-note">Сколько процессов разбудило каждое действие. Строка с большим числом доставок при малом входе — первый кандидат на адресную рассылку.</p>
</section>
</div>

<section class="pf-card">
<header class="pf-card-head">
<h3 class="pf-card-title">${ic('layers')} Зонд виджетов</h3>
<span class="pf-legend">
<span class="pf-badge" id="pf-probe-count">0</span>
<span class="pf-scale" id="pf-probe-support">longtask: —</span>
</span>
</header>
<div class="pf-probe-head">
<span>Виджет</span><span>Нагрузка main-thread</span><span>%</span><span>Анимации</span><span>DOM</span><span>Heap</span>
</div>
<div class="pf-table" id="pf-probes"></div>
<div class="pf-empty" id="pf-probes-empty">Ни один виджет ещё не прислал зонд. Откройте OBS со сценами пака — данные приходят вместе с телеметрией каждые 4–10 секунд.</div>
<p class="pf-note">Нагрузка — доля времени, когда поток виджета был заблокирован задачами длиннее 50 мс. Анимации — число активных CSS-анимаций и переходов на странице. Зонд не видит работу GPU: стоимость blur и backdrop-filter проверяется по ЦП/ГП процессов obs-browser-page в Диспетчере задач.</p>
</section>

<div class="pf-grid">
<section class="pf-card">
<header class="pf-card-head"><h3 class="pf-card-title">${ic('layers')} Кто шумит</h3><span class="pf-badge" id="pf-widget-total">0</span></header>
<div class="pf-table" id="pf-widgets"></div>
<div class="pf-empty" id="pf-widgets-empty">Ни один виджет не зарегистрирован.</div>
</section>
<section class="pf-card">
<header class="pf-card-head"><h3 class="pf-card-title">${ic('smartphone')} Нагрузка лаунчера</h3></header>
<div class="pf-kv">
<div class="pf-kv-row"><span>Принято событий</span><b id="pf-l-count">0</b></div>
<div class="pf-kv-row"><span>Событий в секунду</span><b id="pf-l-rate">0.0</b></div>
<div class="pf-kv-row"><span>Виджетов в OBS</span><b id="pf-l-obs">0</b></div>
<div class="pf-kv-row"><span>Анимаций всего</span><b id="pf-l-anims">—</b></div>
<div class="pf-kv-row"><span>Макс. нагрузка виджета</span><b id="pf-l-load">—</b></div>
<div class="pf-kv-row"><span>FPS частиц</span><b id="pf-l-fps">—</b></div>
<div class="pf-kv-row"><span>Опрос инструмента</span><b id="pf-l-poll">1 req/с</b></div>
</div>
<p class="pf-note">Это собственный main-thread лаунчера: столько обработчиков он выполняет. При закрытом экране опрос останавливается.</p>
</section>
</div>

<section class="pf-card">
<header class="pf-card-head"><h3 class="pf-card-title">${ic('alertTriangle')} Что видно по цифрам</h3></header>
<div class="pf-findings" id="pf-findings"></div>
</section>

<section class="pf-card">
<header class="pf-card-head">
<h3 class="pf-card-title">${ic('flask')} Протокол «до / после»</h3>
<div class="pf-slot-btns">
<button class="pf-btn pf-btn-ghost pf-btn-sm" type="button" data-pf-save="A">Сохранить в A</button>
<button class="pf-btn pf-btn-ghost pf-btn-sm" type="button" data-pf-save="B">Сохранить в B</button>
<button class="pf-btn pf-btn-ghost pf-btn-sm" type="button" id="pf-clear-reports">Очистить</button>
</div>
</header>
<div class="pf-reports" id="pf-reports"></div>
<div class="pf-compare" id="pf-compare"></div>
<p class="pf-note">Снимите замер A до изменения, затем B после — в том же режиме: та же сцена, тот же эфир, та же длительность. Все топы считаются как дельта внутри окна, поэтому замер B больше не наследует цифры замера A.</p>
</section>
</div>`;
}