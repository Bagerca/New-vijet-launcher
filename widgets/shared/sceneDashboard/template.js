// ФАЙЛ: widgets/shared/sceneDashboard/template.js
/* ФАЙЛ: widgets/shared/sceneDashboard/template.js — v2
* ЧИСТАЯ РАЗМЕТКА ЭКРАНОВ СЦЕН. Возвращает HTML-строку, ничего не монтирует.
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v1:
*   Убрано поле «Подсказка внутри колодца» (chatHint): заглушки в колодце
*   больше нет ни на одной сцене — тело пустое, поверх рисует виджет чата.
*   Колодец стал общим (shared/sceneChatWell.js), у него остался только
*   заголовок и тумблер видимости. Ключ chatHint живёт в конфиге как legacy.
*
* SAFE_ZONES импортируется напрямую и читается В МОМЕНТ РЕНДЕРА:
* это live-binding ESM, массив наполняется асинхронно из манифеста
* раскладки. Снимать копию на старте модуля нельзя — направляющие
* froze бы в состоянии «только внутренняя геометрия».
*/
import { KINDS } from './constants.js';
import {
ic, esc, TEXT_MAX, LIMITS, PALETTES, SAFE_ZONES, TARGETS, QUICK_SECONDS,
clampInt
} from '../sceneScreens.js';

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

export function renderTemplate(kind, state, params) {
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
<label class="sc-toggle">
<span>Показывать колодец чата<em class="sc-toggle-note">стекло с заголовком под ленту чата справа</em></span>
<input type="checkbox" id="sc-show-chat" data-sc-key="showChatPanel" ${c.showChatPanel ? 'checked' : ''}>
<div class="sc-track"></div>
</label>
<div class="sc-note">Колодец одинаков на «Начале», «Конце» и «Общении»: заголовок и пустое тело. Сообщения рисует виджет чата поверх стекла — подсказки внутри больше нет.</div>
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