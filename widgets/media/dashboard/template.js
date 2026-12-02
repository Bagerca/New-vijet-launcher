/* ФАЙЛ: widgets/socials/dashboard/template.js — v2 (kit: шапка + стенд + модалка команд; панели без дублей) */
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import { normalizeNetworks, intervalFrom } from '../networks.js';
import { ic, esc, HEADER_CFG, STAGE_CFG, socialsOf } from './constants.js';

export function renderTemplate(state) {
  const c = socialsOf(state);
  const interval = intervalFrom(c);
  const list = normalizeNetworks(c);
  const sliderVal = Math.max(3, Math.min(120, interval));
  const fill = ((sliderVal - 3) / 117) * 100;
  return `
<div class="sd-main" id="sd-main">
<section class="sd-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
<div class="sd-now" id="sd-now">
<div class="sd-now-icon" id="sd-now-icon">${ic('noSignal')}</div>
<div class="sd-now-body">
<span class="sd-now-label">Сейчас на экране</span>
<span class="sd-now-title" id="sd-now-title">Ожидание виджета</span>
<span class="sd-now-handle" id="sd-now-handle">—</span>
</div>
<span class="sd-now-pos" id="sd-now-pos">${list.length} в списке</span>
</div>
</section>
<div class="sd-grid">
<section class="sd-net-panel">
<header class="sd-panel-head">
<div class="sd-panel-top">
<span>Платформы</span>
<span class="sd-badge" id="sd-net-count">0</span>
</div>
<div class="sd-panel-note">Порядок сверху вниз = порядок показа на стриме.</div>
</header>
<div class="sd-net-scroll" id="sd-net-scroll">
<div class="sd-net-list" id="sd-net-list"></div>
<div class="sd-net-empty is-hidden" id="sd-net-empty">
${ic('globe')}
<div class="sd-net-empty-title">Список пуст</div>
<div class="sd-net-empty-sub">Добавьте первую платформу ниже — она сразу появится на стенде.</div>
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
<section class="sd-panel">
<div class="sd-block">
<span class="sd-label">Интервал смены</span>
<div class="sd-interval">
<input type="range" id="sd-interval" min="3" max="120" step="1" value="${sliderVal}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="Интервал смены, секунды">
<input type="number" id="sd-interval-num" class="sd-num" min="3" max="600" step="1" value="${interval}" aria-label="Интервал смены числом">
<span class="sd-unit">сек</span>
</div>
<div class="sd-cycle" id="sd-cycle">
<div class="sd-cycle-track"><div class="sd-cycle-fill" id="sd-cycle-fill"></div></div>
<span class="sd-cycle-left" id="sd-cycle-left">—</span>
</div>
</div>
<div class="sd-block">
<div class="sd-block-head">
<span class="sd-label">Порядок показа</span>
<button class="sd-btn sd-btn-ghost sd-btn-sm" id="sd-next" type="button">${ic('skip')} Следующая</button>
</div>
<div class="sd-order-scroll" id="sd-order-scroll">
<div class="sd-order" id="sd-order"></div>
<div class="sd-order-empty is-hidden" id="sd-order-empty">Активных соцсетей нет — включите платформу и заполните ссылку.</div>
</div>
</div>
</section>
</div>
<div class="sd-toasts" id="sd-toasts"></div>
</div>`;
}