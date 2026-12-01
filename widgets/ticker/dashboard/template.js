/* ФАЙЛ: widgets/ticker/dashboard/template.js — v1 (разметка дашборда бегущей строки) */
import {
	ic, esc, COMMANDS, PRESETS, LAB_BADGES, SPEED_MIN, SPEED_MAX, INT_MIN, INT_MAX, INT_RANGE_MAX,
	normalizeHex, tickerOf, tickerActive, parseMessages, clampInt
} from './constants.js';

export function renderTemplate(state) {
	const c = tickerOf(state);
	const active = tickerActive(c);
	const speed = clampInt(c.speed, SPEED_MIN, SPEED_MAX, 120);
	const interval = clampInt(c.interval, INT_MIN, INT_MAX, 60);
	const intRange = Math.min(INT_RANGE_MAX, interval);
	const speedFill = ((speed - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100;
	const intFill = ((intRange - INT_MIN) / (INT_RANGE_MAX - INT_MIN)) * 100;
	const messages = String(c.messages ?? '');
	const list = parseMessages(messages);
	const badgeText = String(c.badgeText ?? 'ИНФО');
	const accent = normalizeHex(c.accentColor, '#00ff66');
	const shuffle = c.shuffle === undefined ? true : (c.shuffle === true || String(c.shuffle) === 'true');
	const chips = COMMANDS.map(i => `
<button class="tk-chip" type="button" data-copy="${esc(i.copy)}" title="${esc(i.title)}">
<span class="tk-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');
	const presets = PRESETS.map(p => `
<button class="tk-preset" type="button" data-tk-preset="${p.id}" title="${esc(p.badge)}">${esc(p.label)}</button>`).join('');
	const badgeOpts = LAB_BADGES.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
	const rows = list.map((m, i) => `
<div class="tk-msg-row" data-idx="${i}">
<span class="tk-msg-num">${String(i + 1).padStart(2, '0')}</span>
<span class="tk-msg-text">${esc(m.replace(/<[^>]*>/g, ''))}</span>
<button class="tk-mini-btn tk-msg-show" type="button" data-idx="${i}" title="Показать сейчас поверх очереди">${ic('play')}</button>
</div>`).join('');

	return `
<div class="tk-main" id="tk-main">
<section class="tk-card card">
<header class="tk-head">
<div class="tk-head-left">
<h3 class="tk-title">${ic('queue')} Бегущая строка</h3>
<span class="tk-badge" id="tk-badge-server">СЕРВЕР</span>
<span class="tk-badge" id="tk-badge-state">НА ЭКРАНЕ</span>
<span class="tk-badge" id="tk-badge-source">СИГНАЛ</span>
</div>
<div class="tk-head-right">
<label class="tk-toggle tk-toggle-head" title="Мастер-выключатель: показывать строку на стриме">
<span>СТРОКА ВКЛ.</span>
<input type="checkbox" id="tk-master" data-tk-key="isActive" ${active ? 'checked' : ''}>
<div class="tk-track"></div>
</label>
<button class="tk-icon-btn" id="tk-refresh" type="button" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="tk-stage" id="tk-stage" style="--stage-accent:${esc(accent)};">
<div class="tk-stage-frame" id="tk-stage-frame"></div>
<div class="tk-stage-loading" id="tk-stage-loading"><div class="tk-spinner"></div><span>Загружаю виджет…</span></div>
<div class="tk-stage-off is-hidden" id="tk-stage-off">
<div class="tk-stage-off-icon">${ic('noSignal')}</div>
<div class="tk-stage-off-title">Строка скрыта</div>
<div class="tk-stage-off-sub">Очередь и расписание сохраняются, но на стриме строка не показывается.</div>
<button class="tk-btn tk-btn-primary" id="tk-off-show" type="button">${ic('power')} Показать на экране</button>
</div>
<div class="tk-stage-hud"><span class="tk-hud-chip" id="tk-hud-state">ОЖИДАНИЕ</span></div>
</div>
<div class="tk-now" id="tk-now" style="--now-accent:${esc(accent)};">
<span class="tk-now-badge" id="tk-now-badge">${esc(badgeText)}</span>
<div class="tk-now-body">
<span class="tk-now-label">Сейчас на экране</span>
<span class="tk-now-text" id="tk-now-text">Ожидание следующей новости</span>
<div class="tk-now-bar"><div class="tk-now-fill" id="tk-now-fill"></div></div>
</div>
<div class="tk-now-side">
<span class="tk-now-count" id="tk-now-count">—</span>
<span class="tk-now-source" id="tk-now-source">НЕТ СИГНАЛА</span>
</div>
</div>
</section>
<div class="tk-grid">
<div class="tk-col">
<section class="tk-panel">
<div class="tk-panel-head">
<span class="tk-label">Лента сообщений</span>
<span class="tk-badge" id="tk-msg-count">${list.length}</span>
</div>
<div class="tk-note">Каждая строка — отдельная новость. Плановые новости идут по очереди, срочные перебивают их.</div>
<textarea class="tk-textarea" id="tk-messages" data-tk-key="messages" rows="5" placeholder="Каждое сообщение с новой строки. Можно <span class='t-highlight'>ТЕГ</span>">${esc(messages)}</textarea>
<div class="tk-msg-list" id="tk-msg-list">${rows}</div>
<div class="tk-msg-empty ${list.length ? 'is-hidden' : ''}" id="tk-msg-empty">Лента пуста — добавьте первую строку ниже.</div>
<div class="tk-add-row">
<input type="text" class="tk-input" id="tk-add-input" placeholder="Новая строка ленты…" maxlength="200" aria-label="Новая строка">
<button class="tk-btn tk-btn-primary" id="tk-add-btn" type="button">${ic('plus')} Добавить</button>
</div>
</section>
<section class="tk-panel">
<div class="tk-panel-head">
<span class="tk-label">Ритм и оформление</span>
<span class="tk-note">Применяется на лету — в превью и в OBS.</span>
</div>
<div class="tk-slider">
<span class="tk-slider-name">Скорость</span>
<input type="range" id="tk-speed" min="${SPEED_MIN}" max="${SPEED_MAX}" step="5" value="${speed}" style="--range-fill:${speedFill.toFixed(2)}%;" aria-label="Скорость прокрутки">
<input type="number" id="tk-speed-num" class="tk-num" min="${SPEED_MIN}" max="${SPEED_MAX}" step="5" value="${speed}" aria-label="Скорость числом">
<span class="tk-unit">px/с</span>
</div>
<div class="tk-slider">
<span class="tk-slider-name">Интервал</span>
<input type="range" id="tk-interval" min="${INT_MIN}" max="${INT_RANGE_MAX}" step="1" value="${intRange}" style="--range-fill:${intFill.toFixed(2)}%;" aria-label="Интервал между новостями">
<input type="number" id="tk-interval-num" class="tk-num" min="${INT_MIN}" max="${INT_MAX}" step="1" value="${interval}" aria-label="Интервал числом">
<span class="tk-unit">сек</span>
</div>
<label class="tk-toggle">
<span>Перемешивать очередь<em class="tk-toggle-note">случайный порядок плановых новостей</em></span>
<input type="checkbox" id="tk-shuffle" data-tk-key="shuffle" ${shuffle ? 'checked' : ''}>
<div class="tk-track"></div>
</label>
<label class="tk-field">
<span class="tk-field-label">Бейдж плановых новостей</span>
<input type="text" class="tk-input" id="tk-badge-text" data-tk-key="badgeText" value="${esc(badgeText)}" maxlength="16" placeholder="ИНФО">
</label>
<div class="tk-color-row">
<span>Цвет акцента</span>
<span class="tk-hex" id="tk-color-hex">${esc(accent)}</span>
<input type="color" class="tk-color" id="tk-color" data-tk-key="accentColor" value="${esc(accent)}" aria-label="Цвет акцента">
<button class="tk-mini-btn" id="tk-color-brand" type="button" title="Вернуть фирменный цвет">${ic('sync')}</button>
</div>
<div class="tk-actions">
<button class="tk-btn tk-btn-danger" id="tk-reset" type="button">${ic('trash')} Сбросить виджет к настройкам по умолчанию</button>
</div>
<div class="tk-cmds">
<div class="tk-cmds-head">${ic('twitch')} <span>Команды чата для модераторов — клик копирует</span></div>
<div class="tk-chips">${chips}</div>
</div>
</section>
</div>
<div class="tk-col">
<section class="tk-panel">
<div class="tk-panel-head">
<span class="tk-label">Лаборатория новостей</span>
<span class="tk-note">Срочная новость перебивает текущую.</span>
</div>
<div class="tk-presets">${presets}</div>
<label class="tk-field">
<span class="tk-field-label">Текст срочной новости</span>
<input type="text" class="tk-input" id="tk-lab-msg" value="ВНИМАНИЕ! Вы пробили цель по лайкам!" maxlength="200" placeholder="Текст новости">
</label>
<div class="tk-row2">
<label class="tk-field">
<span class="tk-field-label">Бейдж</span>
<select class="tk-select" id="tk-lab-badge">${badgeOpts}</select>
</label>
<label class="tk-field">
<span class="tk-field-label">Цвет</span>
<input type="color" class="tk-color tk-color-wide" id="tk-lab-color" value="#00ff66" aria-label="Цвет срочной новости">
</label>
</div>
<div class="tk-lab-actions">
<button class="tk-btn tk-btn-primary tk-grow" id="tk-lab-send" type="button">${ic('play')} Срочная новость</button>
<button class="tk-btn tk-btn-ghost" id="tk-skip" type="button" title="Убрать текущую и уйти в интервал">${ic('skip')} Пропустить</button>
<button class="tk-btn tk-btn-ghost" id="tk-next" type="button" title="Показать следующую прямо сейчас">${ic('queue')} Следующая</button>
</div>
</section>
<section class="tk-log-panel">
<header class="tk-log-head">
<div class="tk-log-top">
<span>Живой журнал</span>
<span class="tk-badge" id="tk-log-count">0</span>
</div>
<div class="tk-stats">
<div class="tk-stat"><span class="tk-stat-val" id="tk-stat-total">0</span><span class="tk-stat-name">показано</span></div>
<div class="tk-stat"><span class="tk-stat-val" id="tk-stat-priority">0</span><span class="tk-stat-name">срочных</span></div>
<div class="tk-stat"><span class="tk-stat-val" id="tk-stat-avg">—</span><span class="tk-stat-name">средний эфир</span></div>
</div>
</header>
<div class="tk-log-scroll" id="tk-log-scroll">
<div class="tk-log" id="tk-log"></div>
<div class="tk-log-empty" id="tk-log-empty">
${ic('queue')}
<div class="tk-log-empty-title">Журнал пуст</div>
<div class="tk-log-empty-sub">Отправьте новость из лаборатории или дождитесь плановой — записи появятся здесь.</div>
</div>
</div>
<footer class="tk-log-foot">
<span class="tk-log-note">Локально, последние 60 записей.</span>
<button class="tk-btn tk-btn-ghost tk-btn-sm" id="tk-log-clear" type="button">${ic('trash')} Очистить</button>
</footer>
</section>
</div>
</div>
<div class="tk-toasts" id="tk-toasts"></div>
</div>`;
}