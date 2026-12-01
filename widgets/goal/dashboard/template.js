/* ФАЙЛ: widgets/goal/dashboard/template.js — v1 (разметка дашборда шкалы цели) */
import {
	ic, esc, COMMANDS, SCOPES, BRAND_COLOR, TARGET_MIN, TARGET_MAX,
	TARGET_RANGE_MIN, TARGET_RANGE_MAX, TARGET_STEP,
	normalizeHex, goalOf, goalActive, goalTarget, fmtInt
} from './constants.js';

export function renderTemplate(state) {
	const c = goalOf(state);
	const active = goalActive(c);
	const target = goalTarget(c);
	const title = String(c.goalTitle ?? 'ФОЛЛОВЕРЫ:');
	const color = normalizeHex(c.goalColor, BRAND_COLOR);
	const rangeVal = Math.max(TARGET_RANGE_MIN, Math.min(TARGET_RANGE_MAX, target));
	const fill = ((rangeVal - TARGET_RANGE_MIN) / (TARGET_RANGE_MAX - TARGET_RANGE_MIN)) * 100;
	const chips = COMMANDS.map(item => `
<button class="gd-chip" type="button" data-copy="${esc(item.copy)}" title="${esc(item.title)}">
<span class="gd-chip-ic">${ic('copy')}</span><code>${esc(item.cmd)}</code>
</button>`).join('');
	const scopes = SCOPES.map(s => `
<button class="gd-seg-btn ${s.id === 'preview' ? 'is-active' : ''}" type="button" data-gd-scope="${s.id}" aria-pressed="${s.id === 'preview'}" title="${esc(s.title)}">${esc(s.label)}</button>`).join('');

	return `
<div class="gd-main" id="gd-main">
<section class="gd-card card">
<header class="gd-head">
<div class="gd-head-left">
<h3 class="gd-title">${ic('target')} Шкала цели</h3>
<span class="gd-badge" id="gd-badge-server">СЕРВЕР</span>
<span class="gd-badge" id="gd-badge-state">НА ЭКРАНЕ</span>
<span class="gd-badge" id="gd-badge-source">СИГНАЛ</span>
</div>
<div class="gd-head-right">
<label class="gd-toggle gd-toggle-head" title="Мастер-выключатель: показывать шкалу на стриме">
<span>ШКАЛА ВКЛ.</span>
<input type="checkbox" id="gd-master" data-gd-key="isActive" ${active ? 'checked' : ''}>
<div class="gd-track"></div>
</label>
<button class="gd-icon-btn" id="gd-refresh" type="button" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="gd-stage" id="gd-stage" style="--stage-accent:${esc(color)};">
<div class="gd-stage-frame" id="gd-stage-frame"></div>
<div class="gd-stage-loading" id="gd-stage-loading"><div class="gd-spinner"></div><span>Загружаю виджет…</span></div>
<div class="gd-stage-off is-hidden" id="gd-stage-off">
<div class="gd-stage-off-icon">${ic('noSignal')}</div>
<div class="gd-stage-off-title">Шкала скрыта</div>
<div class="gd-stage-off-sub">Фолловеры продолжают считаться, но на стриме шкала не показывается.</div>
<button class="gd-btn gd-btn-primary" id="gd-off-show" type="button">${ic('power')} Показать на экране</button>
</div>
<div class="gd-stage-hud"><span class="gd-hud-chip is-hidden" id="gd-hud-sim">ТЕСТ-ЗНАЧЕНИЕ</span></div>
</div>
<div class="gd-now" id="gd-now" style="--now-accent:${esc(color)};">
<div class="gd-now-figure">
<span class="gd-now-percent" id="gd-now-percent">0%</span>
<div class="gd-now-counts">
<span id="gd-now-current">0</span><em>/</em><span id="gd-now-target">${fmtInt(target)}</span>
</div>
</div>
<div class="gd-now-bar"><div class="gd-now-fill" id="gd-now-fill"></div></div>
<div class="gd-now-side">
<span class="gd-now-flag" id="gd-now-flag">В ПРОЦЕССЕ</span>
<span class="gd-now-source" id="gd-now-source">НЕТ СИГНАЛА</span>
</div>
</div>
</section>
<div class="gd-grid">
<div class="gd-col">
<section class="gd-panel">
<div class="gd-panel-head">
<span class="gd-label">Цель и оформление</span>
<span class="gd-note">Применяется на лету — в превью и в OBS.</span>
</div>
<div class="gd-slider">
<span class="gd-slider-name">Цель</span>
<input type="range" id="gd-target" min="${TARGET_RANGE_MIN}" max="${TARGET_RANGE_MAX}" step="${TARGET_STEP}" value="${rangeVal}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="Цель по фолловерам">
<input type="number" id="gd-target-num" class="gd-num" min="${TARGET_MIN}" max="${TARGET_MAX}" step="1" value="${target}" aria-label="Цель числом">
</div>
<div class="gd-stepper">
<span class="gd-slider-name">Шаг ±${TARGET_STEP}</span>
<div class="gd-stepper-box">
<button class="gd-mini-btn" id="gd-target-minus" type="button" aria-label="Уменьшить цель">${ic('minus')}</button>
<span class="gd-stepper-val" id="gd-target-val">${fmtInt(target)}</span>
<button class="gd-mini-btn" id="gd-target-plus" type="button" aria-label="Увеличить цель">${ic('plus')}</button>
</div>
<span class="gd-unit">фолловеров</span>
</div>
<label class="gd-field">
<span class="gd-field-label">Подпись цели</span>
<input type="text" class="gd-input" id="gd-title" data-gd-key="goalTitle" value="${esc(title)}" maxlength="40" placeholder="ФОЛЛОВЕРЫ:">
</label>
<div class="gd-color-row">
<span>Цвет шкалы</span>
<span class="gd-hex" id="gd-color-hex">${esc(color)}</span>
<input type="color" class="gd-color" id="gd-color" data-gd-key="goalColor" value="${esc(color)}" aria-label="Цвет шкалы">
<button class="gd-mini-btn" id="gd-color-brand" type="button" title="Вернуть фирменный цвет">${ic('sync')}</button>
</div>
<div class="gd-note">При достижении цели шкала автоматически становится золотой — независимо от выбранного цвета.</div>
<div class="gd-actions">
<button class="gd-btn gd-btn-danger" id="gd-reset" type="button">${ic('trash')} Сбросить виджет к настройкам по умолчанию</button>
</div>
<div class="gd-cmds">
<div class="gd-cmds-head">${ic('twitch')} <span>Команды чата для модераторов — клик копирует</span></div>
<div class="gd-chips">${chips}</div>
</div>
</section>
<section class="gd-panel">
<div class="gd-panel-head">
<span class="gd-label">Лаборатория прогресса</span>
<div class="gd-seg" role="group" aria-label="Куда уходит симуляция">${scopes}</div>
</div>
<div class="gd-note">Симуляция подменяет значение только для проверки оформления и не трогает реальный счётчик Twitch.</div>
<div class="gd-lab-btns">
<button class="gd-btn gd-btn-ghost" type="button" data-gd-lab="1">${ic('plus')} 1</button>
<button class="gd-btn gd-btn-ghost" type="button" data-gd-lab="10">${ic('plus')} 10</button>
<button class="gd-btn gd-btn-ghost" type="button" data-gd-lab="50">${ic('plus')} 50</button>
<button class="gd-btn gd-btn-gold" type="button" data-gd-lab="complete" title="Подставить значение цели — проверить золотое состояние">${ic('check')} Завершить</button>
</div>
<div class="gd-lab-set">
<input type="number" id="gd-sim-num" class="gd-num" min="0" max="1000000" step="1" value="${target}" aria-label="Точное значение симуляции">
<button class="gd-btn gd-btn-primary" type="button" data-gd-lab="set">${ic('play')} Показать</button>
<button class="gd-btn gd-btn-ghost" type="button" data-gd-lab="clear" title="Вернуть реальные фолловеры">${ic('sync')} Реальные</button>
</div>
<div class="gd-note" id="gd-lab-note">Сейчас симуляция уходит только в превью.</div>
</section>
</div>
<section class="gd-log-panel">
<header class="gd-log-head">
<div class="gd-log-top">
<span>Прирост фолловеров</span>
<span class="gd-badge" id="gd-log-count">0</span>
</div>
<div class="gd-stats">
<div class="gd-stat"><span class="gd-stat-val" id="gd-stat-gain">0</span><span class="gd-stat-name">за сессию</span></div>
<div class="gd-stat"><span class="gd-stat-val" id="gd-stat-max">0</span><span class="gd-stat-name">макс. скачок</span></div>
<div class="gd-stat"><span class="gd-stat-val" id="gd-stat-left">—</span><span class="gd-stat-name">до цели</span></div>
</div>
</header>
<div class="gd-log-scroll" id="gd-log-scroll">
<div class="gd-log" id="gd-log"></div>
<div class="gd-log-empty" id="gd-log-empty">
${ic('target')}
<div class="gd-log-empty-title">Журнал пуст</div>
<div class="gd-log-empty-sub">Как только на канал придут новые фолловеры, здесь появятся скачки счётчика. Записи сохраняются между заходами.</div>
</div>
</div>
<footer class="gd-log-foot">
<span class="gd-log-note">Локально, последние 60 записей.</span>
<button class="gd-btn gd-btn-ghost gd-btn-sm" id="gd-log-clear" type="button">${ic('trash')} Очистить</button>
</footer>
</section>
</div>
<div class="gd-toasts" id="gd-toasts"></div>
</div>`;
}