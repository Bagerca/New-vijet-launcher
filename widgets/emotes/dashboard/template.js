// ФАЙЛ: widgets/emotes/dashboard/template.js
/* ФАЙЛ: widgets/emotes/dashboard/template.js — v3
* Верх страницы — как у «Карточки активности»: шапка кита + превью.
* Ниже две колонки: слева компактная «Режим и поведение» (карточки режима,
* лимит, очистка), справа широкая «Лаборатория».
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2:
*   Блок «Связь с OBS» удалён целиком (диагностика, чипы реестра, кнопки
*   «Починить источник» / «Перезагрузить») — перезапуск превью есть в шапке.
*   Строка-инструкция про лимит под степпером удалена; смысл лимита остался
*   в title степпера и в команде !emotesmax модалки команд.
*/
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import {
  ic, esc, HEADER_CFG, STAGE_CFG, MODES, TARGETS, PRESETS,
  LIMITS, EMOTES_DEFAULTS, clampInt, emotesOf, modeOf
} from './constants.js';

function presetCard(p) {
  const total = p.emotes.reduce((s, e) => s + (Number(e.count) || 0), 0);
  const imgs = p.emotes.slice(0, 3).map(e =>
    `<img class="em-preset-img" src="${esc(e.url)}" alt="" loading="lazy" decoding="async">`
  ).join('');
  return `
<button class="em-preset-card" type="button" data-em-act="preset" data-arg="${esc(p.id)}" title="Отправить ${esc(p.label)} по выбранному адресату">
<span class="em-preset-stage">${imgs}<span class="em-preset-count">×${total}</span></span>
<span class="em-preset-label">${esc(p.label)}</span>
</button>`;
}

export function renderTemplate(state) {
  const c = emotesOf(state);
  const mode = modeOf(c);
  const maxEmotes = clampInt(c.maxEmotes, LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], EMOTES_DEFAULTS.maxEmotes);

  const modes = MODES.map(m => `
<button class="em-mode-card ${m.id === mode ? 'is-active' : ''}" type="button" data-em-set="mode" data-em-value="${m.id}" aria-pressed="${m.id === mode}" title="${esc(m.hint)}">
<span class="em-mode-name">${esc(m.label)}</span>
<span class="em-mode-hint">${esc(m.hint)}</span>
<span class="em-mode-check">${ic('check')}</span>
</button>`).join('');

  const targets = TARGETS.map(t => `
<button class="em-seg-btn ${t.id === 'all' ? 'is-active' : ''}" type="button" data-em-act="target" data-arg="${t.id}" aria-pressed="${t.id === 'all'}" title="${esc(t.title)}">${esc(t.label)}</button>`).join('');

  const presets = PRESETS.map(presetCard).join('');

  return `
<div class="em-main" id="em-main">
<section class="em-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
</section>
<div class="em-grid">
<section class="em-panel" id="em-behavior">
<div class="em-panel-head">
<span class="em-label">Режим и поведение</span>
<span class="em-note">На лету — в превью и в OBS.</span>
</div>
<div class="em-modes" role="group" aria-label="Режим анимации">${modes}</div>
<div class="em-stepper">
<span class="em-stepper-name" title="Лимит на одно сообщение: действует и для чата, и для тестов. Команда: !emotesmax">Смайлов за сообщение</span>
<div class="em-stepper-box">
<button class="em-mini-btn" type="button" data-em-act="max-minus" id="em-max-minus" aria-label="Уменьшить лимит">${ic('minus')}</button>
<span class="em-stepper-val" id="em-max-val">${maxEmotes}</span>
<button class="em-mini-btn" type="button" data-em-act="max-plus" id="em-max-plus" aria-label="Увеличить лимит">${ic('plus')}</button>
</div>
<span class="em-unit">шт</span>
</div>
<button class="em-btn em-btn-danger em-btn-block" type="button" data-em-act="clear" id="em-clear" disabled>${ic('trash')} Очистить экран</button>
</section>
<section class="em-panel em-lab" id="em-lab">
<div class="em-panel-head">
<span class="em-label">Лаборатория смайлов</span>
<span class="em-note">Клик по карточке — залп по выбранному адресату.</span>
</div>
<div class="em-target">
<span class="em-target-name">Куда слать тесты</span>
<div class="em-seg" role="group" aria-label="Адресат теста">${targets}</div>
</div>
<div class="em-presets">${presets}</div>
<div class="em-lab-actions">
<button class="em-btn em-btn-ghost" type="button" data-em-act="storm" title="Пять разных залпов подряд">${ic('queue')} Шторм ×5</button>
<span class="em-note">Не больше 100 смайлов одновременно на экране — защита OBS от перегрузки.</span>
</div>
<div class="em-note" id="em-lab-note">Смайлы берутся из чата автоматически: нативные Twitch + 7TV / BTTV / FFZ.</div>
</section>
</div>
<div class="em-toasts" id="em-toasts"></div>
</div>`;
}