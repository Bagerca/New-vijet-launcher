// ФАЙЛ: widgets/ticker/dashboard/template.js
/* ФАЙЛ: widgets/ticker/dashboard/template.js — v3
*
* Верх — шапка кита + превью. Слева «Ротация», «Оформление», «Лаборатория».
* Справа лента: строки редактируются как ТЕГ + ТЕКСТ, без HTML в поле ввода.
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2:
*   Ползунки скорости и интервала удалены — темп задаётся паком.
*   Список строк НЕ рендерится здесь: им целиком владеет MessagesPanel.
*   Прежняя двойная отрисовка (строка из шаблона + строка контроллера)
*   давала дубли с одинаковым номером — теперь контейнер пуст при монтировании.
*   Добавлена кнопка «Стандартная лента» и колонки-заголовки ТЕГ / ТЕКСТ.
*/
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import {
  ic, esc, HEADER_CFG, STAGE_CFG, PRESETS, LAB_BADGES, TAG_MAX, TEXT_MAX,
  normalizeHex, tickerOf, parseMessages
} from './constants.js';

export function renderTemplate(state) {
  const c = tickerOf(state);
  const list = parseMessages(c.messages);
  const badgeText = String(c.badgeText ?? 'ИНФО');
  const accent = normalizeHex(c.accentColor, '#00ff66');
  const shuffle = c.shuffle === undefined ? true : (c.shuffle === true || String(c.shuffle) === 'true');

  const presets = PRESETS.map(p => `<button class="tk-preset" type="button" data-tk-preset="${p.id}" title="${esc(p.badge)}">${esc(p.label)}</button>`).join('');
  const badgeOpts = LAB_BADGES.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');

  return `
<div class="tk-main" id="tk-main">
<section class="tk-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
</section>
<div class="tk-grid">
<section class="tk-panel">
<div class="tk-section">
<div class="tk-panel-head">
<span class="tk-label">Ротация</span>
<span class="tk-note">Темп задаётся паком.</span>
</div>
<label class="tk-toggle">
<span>Перемешивать очередь<em class="tk-toggle-note">случайный порядок плановых новостей</em></span>
<input type="checkbox" id="tk-shuffle" data-tk-key="shuffle" ${shuffle ? 'checked' : ''}>
<div class="tk-track"></div>
</label>
<div class="tk-cycle">
<div class="tk-cycle-track"><div class="tk-cycle-fill" id="tk-cycle-fill"></div></div>
<span class="tk-cycle-left" id="tk-cycle-left">—</span>
</div>
</div>
<div class="tk-section">
<span class="tk-label">Оформление</span>
<label class="tk-field">
<span class="tk-field-label">Бейдж плановых новостей</span>
<input type="text" class="tk-input" id="tk-badge-text" data-tk-key="badgeText" value="${esc(badgeText)}" maxlength="16" placeholder="ИНФО">
</label>
<div class="tk-color-row">
<span>Цвет акцента</span>
<span class="tk-hex" id="tk-color-hex">${esc(accent)}</span>
<input type="color" class="tk-color" id="tk-color" data-tk-key="accentColor" value="${esc(accent)}" aria-label="Цвет акцента">
<button class="tk-mini-btn" id="tk-color-brand" type="button" title="Вернуть фирменный цвет" aria-label="Вернуть фирменный цвет">${ic('sync')}</button>
</div>
</div>
<div class="tk-section">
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
</div>
</section>
<section class="tk-feed-panel">
<header class="tk-feed-head">
<div class="tk-feed-head-top">
<span>Лента сообщений</span>
<span class="tk-feed-head-side">
<span class="tk-badge" id="tk-feed-count">${list.length}</span>
<button class="tk-btn tk-btn-ghost tk-btn-sm" id="tk-feed-standard" type="button" title="Добавить все новости пака, которых ещё нет в ленте">${ic('plus')} Стандартная лента</button>
</span>
</div>
<div class="tk-note">Строка = одна новость. Слева тег — он показывается цветным бейджем, справа текст. Стрелки меняют порядок, «плей» выводит строку поверх очереди.</div>
<div class="tk-feed-cols">
<span></span>
<span>Тег</span>
<span>Текст новости</span>
<span></span>
</div>
</header>
<div class="tk-feed-scroll">
<div class="tk-feed-list" id="tk-feed-list"></div>
<div class="tk-feed-empty ${list.length ? 'is-hidden' : ''}" id="tk-feed-empty">
${ic('queue')}
<div class="tk-feed-empty-title">Лента пуста</div>
<div class="tk-feed-empty-sub">Добавьте строку ниже или нажмите «Стандартная лента» — в ней все новости пака.</div>
</div>
</div>
<footer class="tk-add-row">
<input type="text" class="tk-add-tag" id="tk-add-tag" placeholder="ТЕГ" maxlength="${TAG_MAX}" aria-label="Тег новой строки">
<input type="text" class="tk-input" id="tk-add-text" placeholder="Текст новости…" maxlength="${TEXT_MAX}" aria-label="Текст новой строки">
<button class="tk-btn tk-btn-primary" id="tk-add-btn" type="button">${ic('plus')} Добавить</button>
</footer>
</section>
</div>
<div class="tk-toasts" id="tk-toasts"></div>
</div>`;
}