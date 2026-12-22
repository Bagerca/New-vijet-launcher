// widgets/socials/dashboard/template.js
/* ФАЙЛ: widgets/socials/dashboard/template.js — v6
* Верх страницы — как у «Карточки активности»: шапка кита + превью.
* Ниже две колонки того же ритма, что у медиа: слева компакльная «Ротация»,
* справа широкий список платформ.
*
* Убрано: полоса «сейчас» под превью, HUD-чипы, панели команд и телеметрии,
* переключатель адресата тестовых действий.
*/
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import { normalizeNetworks, intervalFrom } from '../networks.js';
import { ic, HEADER_CFG, STAGE_CFG, INT_MIN, INT_MAX, INT_RANGE_MAX } from './constants.js';

export function renderTemplate(state) {
  const c = state.config.widgets.socials || {};
  const interval = intervalFrom(c);
  const list = normalizeNetworks(c);
  const activeCount = list.filter(n => n.enabled && n.handle).length;
  const sliderVal = Math.max(INT_MIN, Math.min(INT_RANGE_MAX, interval));
  const fill = ((sliderVal - INT_MIN) / (INT_RANGE_MAX - INT_MIN)) * 100;

  return `
<div class="sd-main" id="sd-main">
<section class="sd-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
</section>

<div class="sd-grid">
<section class="sd-panel">
<div class="sd-panel-head">
<span class="sd-label">Ротация</span>
<span class="sd-note">На лету — в превью и в OBS.</span>
</div>
<div class="sd-block">
<span class="sd-label">Интервал смены</span>
<div class="sd-interval">
<input type="range" id="sd-interval" min="${INT_MIN}" max="${INT_RANGE_MAX}" step="1" value="${sliderVal}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="Интервал смены, секунды">
<input type="number" id="sd-interval-num" class="sd-num" min="${INT_MIN}" max="${INT_MAX}" step="1" value="${interval}" aria-label="Интервал смены числом">
<span class="sd-unit">сек</span>
</div>
<div class="sd-cycle" id="sd-cycle">
<div class="sd-cycle-track"><div class="sd-cycle-fill" id="sd-cycle-fill"></div></div>
<span class="sd-cycle-left" id="sd-cycle-left">—</span>
</div>
</div>
<button class="sd-btn sd-btn-ghost" id="sd-next" type="button">${ic('skip')} Следующая соцсеть</button>
<div class="sd-note">«Следующая» и кнопка «плей» в списке выводят платформу сразу — и в превью, и на стриме.</div>
</section>

<section class="sd-net-panel">
<header class="sd-net-head">
<div class="sd-net-head-top">
<span>Платформы</span>
<span class="sd-badge" id="sd-net-count">${activeCount} / ${list.length}</span>
</div>
<div class="sd-note">Порядок сверху вниз = порядок показа на стриме. Стрелки меняют очередь, «плей» выводит платформу сразу.</div>
</header>
<div class="sd-net-scroll" id="sd-net-scroll">
<div class="sd-net-list" id="sd-net-list"></div>
<div class="sd-net-empty is-hidden" id="sd-net-empty">
${ic('globe')}
<div class="sd-net-empty-title">Список пуст</div>
<div class="sd-net-empty-sub">Добавьте первую платформу ниже — она сразу появится на превью.</div>
</div>
</div>
<footer class="sd-add-row">
<div class="sd-select" id="sd-add-select">
<button class="sd-select-btn" type="button" id="sd-add-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Выбор платформы">
<span class="sd-select-val" id="sd-add-val">Платформа</span>
<span class="sd-caret" aria-hidden="true"></span>
</button>
<div class="sd-select-pop" id="sd-add-pop" role="listbox" aria-label="Доступные платформы" hidden></div>
</div>
<button class="sd-btn sd-btn-primary" id="sd-add-confirm" type="button">${ic('plus')} Добавить</button>
</footer>
</section>
</div>
<div class="sd-toasts" id="sd-toasts"></div>
</div>`;
}