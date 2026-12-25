// ФАЙЛ: widgets/blur/dashboard/template.js
/* ФАЙЛ: widgets/blur/dashboard/template.js — v3
* Верх страницы — шапка кита + стенд (scene-режим с моком сцены).
* Ниже ОДНА панель: заголовок, подзаголовок и неоновый цвет в одной форме.
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2: блок «Пресеты» (6 плашек) и подпись про шапку
* удалены. Двухпанельная сетка свёрнута в одну — цвет задаётся пикером
* и кнопкой возврата к фирменному. Обёртка .bl-grid сохранена: правило
* css/views/widgets-v2.css завязано на [class*="-grid"] > * (прямые левые углы).
*/
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import {
  ic, esc, HEADER_CFG, STAGE_CFG, TITLE_MAX, SUB_MAX, BRAND_ACCENT,
  normalizeHex, blurOf, blurTitle, blurSubtitle
} from './constants.js';

export function renderTemplate(state) {
  const c = blurOf(state);
  const title = blurTitle(c);
  const subtitle = blurSubtitle(c);
  const accent = normalizeHex(c.accentColor, BRAND_ACCENT);

  return `
<div class="bl-main" id="bl-main">
<section class="bl-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
</section>
<div class="bl-grid">
<section class="bl-panel">
<div class="bl-panel-head">
<span class="bl-label">Тексты и цвет заглушки</span>
<span class="bl-note">На лету — в превью и в OBS.</span>
</div>
<div class="bl-form">
<label class="bl-field">
<span class="bl-field-label">Заголовок <em class="bl-count" id="bl-title-count">${title.length}/${TITLE_MAX}</em></span>
<input type="text" class="bl-input" id="bl-title" data-bl-key="title" value="${esc(title)}" maxlength="${TITLE_MAX}" placeholder="ПРИВАТНЫЙ РЕЖИМ">
</label>
<label class="bl-field">
<span class="bl-field-label">Подзаголовок <em class="bl-count" id="bl-sub-count">${subtitle.length}/${SUB_MAX}</em></span>
<input type="text" class="bl-input" id="bl-subtitle" data-bl-key="subtitle" value="${esc(subtitle)}" maxlength="${SUB_MAX}" placeholder="Экран временно скрыт">
</label>
<div class="bl-field">
<span class="bl-field-label">Неоновый цвет</span>
<span class="bl-color-row">
<span class="bl-hex" id="bl-color-hex">${esc(accent)}</span>
<input type="color" class="bl-color" id="bl-color" data-bl-key="accentColor" value="${esc(accent)}" aria-label="Неоновый цвет заглушки">
<button class="bl-mini-btn" type="button" data-bl-act="brand" title="Вернуть фирменный розовый" aria-label="Вернуть фирменный розовый">${ic('sync')}</button>
</span>
</div>
<p class="bl-note bl-form-note">Заглушка полностью непрозрачна и лежит выше всех виджетов пака — включая летящие смайлы. Порядок слоёв применяет «Авто-настройка OBS» на Дашборде.</p>
</div>
</section>
</div>
<div class="bl-toasts" id="bl-toasts"></div>
</div>`;
}