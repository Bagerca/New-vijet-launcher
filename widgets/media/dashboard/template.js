// widgets/media/dashboard/template.js
/* ФАЙЛ: widgets/media/dashboard/template.js — v5
* Верх страницы: шапка кита + превью. Полоса «сейчас на экране» под превью убрана —
* карточка видна на самом превью. Блок «Команды чата» убран: список команд
* открывается кнопкой «Команды» в шапке.
*/
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import { mediaLookup, libraryEntries, SORT_OPTIONS } from './library.js';
import { ic, esc, HEADER_CFG, STAGE_CFG, mediaOf, customOf } from './constants.js';

export function renderTemplate(state, params) {
  const c = mediaOf(state);
  const link = String(c.ytLink || '').trim();
  const autoColor = c.autoColor === undefined ? true : (c.autoColor === true || String(c.autoColor) === 'true');
  const accent = String(c.accentColor || '#ff4d85');
  const badge = String(c.badgeText || '');
  const cat = params?.cat === 'series' ? 'series' : 'game';
  const sort = params?.sort === 'title-desc' ? 'title-desc' : 'title';
  const look = mediaLookup(state);
  const entries = libraryEntries(customOf(state));
  const catTotal = entries.filter(e => e.type === cat).length;
  const vid = look.kind === 'youtube' ? look.vid : null;

  const sortOpts = SORT_OPTIONS.map(o => `
<button class="md-sort-opt ${o.id === sort ? 'is-active' : ''}" type="button" role="option" data-value="${o.id}" aria-selected="${o.id === sort}">${esc(o.label)}</button>`).join('');
  const sortLabel = (SORT_OPTIONS.find(o => o.id === sort) || SORT_OPTIONS[0]).label;

  return `
<div class="md-main" id="md-main">
<section class="md-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
</section>
<div class="md-grid">
<section class="md-panel">
<div class="md-section">
<span class="md-label">Реакция на видео</span>
<div class="md-yt-note">Ссылка YouTube перекрывает выбранную карточку библиотеки. Уберёте — карточка вернётся.</div>
<div class="md-input-row">
<input type="text" id="md-yt-input" value="${esc(link)}" placeholder="https://youtu.be/… или ID из 11 символов" aria-label="Ссылка на YouTube">
<button class="md-btn md-btn-primary" id="md-yt-apply" type="button" ${vid ? '' : 'disabled'}>${ic('play')} В эфир</button>
<button class="md-btn md-btn-ghost" id="md-yt-clear" type="button" title="Убрать ссылку — вернуть карточку из библиотеки" aria-label="Убрать ссылку">${ic('close')}</button>
</div>
<div class="md-yt-preview ${link ? 'is-visible' : ''}" id="md-yt-preview">
<img id="md-yt-thumb" alt="" ${vid ? `src="https://img.youtube.com/vi/${vid}/mqdefault.jpg"` : 'class="is-broken"'}>
<div class="md-yt-info">
<span class="md-yt-id" id="md-yt-id">${vid ? `ID: ${esc(vid)}` : 'Ссылка не распознана'}</span>
<span class="md-yt-note ${link && !vid ? 'is-error' : ''}" id="md-yt-error">${!link ? 'Ссылка перекрывает библиотеку. Уберёте — вернётся выбранная карточка.' : (vid ? 'Готово к показу. Нажмите «В эфир».' : 'Нужна ссылка youtu.be / youtube.com или ID из 11 символов.')}</span>
</div>
</div>
</div>
<div class="md-section">
<span class="md-label">Оформление карточки</span>
<label class="md-toggle" title="Цвет берётся из карточки библиотеки или из YouTube">
<span>Авто-цвет из медиа<em class="md-toggle-note">выключите, чтобы задать свой акцент</em></span>
<input type="checkbox" data-md-key="autoColor" ${autoColor ? 'checked' : ''}>
<div class="md-track"></div>
</label>
<div class="md-color-row ${autoColor ? 'is-disabled' : ''}" id="md-color-row">
<span>Свой цвет акцента</span>
<span class="md-color-hex" id="md-color-hex">${autoColor ? 'АВТО' : esc(accent)}</span>
<input type="color" class="md-color-input" data-md-key="accentColor" value="${esc(accent)}" ${autoColor ? 'disabled' : ''} aria-label="Свой цвет акцента">
</div>
<label class="md-field">
<span class="md-field-label">Своя подпись бейджа <em class="md-count" id="md-badge-count">${badge.length}/40</em></span>
<input type="text" data-md-key="badgeText" value="${esc(badge)}" maxlength="40" placeholder="Пусто = авто: СЕЙЧАС ИГРАЕМ / СМОТРИМ / РЕАКЦИЯ">
</label>
<div class="md-yt-note">Мастер-тумблер, сброс и команды чата — в шапке сверху. Клик по карточке библиотеки сразу выводит её на стрим.</div>
</div>
</section>
<section class="md-lib-panel">
<header class="md-lib-header">
<div class="d-flex justify-between align-center">
<span class="md-label">Библиотека медиа</span>
<span class="md-badge" id="md-lib-count">${catTotal} / ${catTotal}</span>
</div>
<div class="md-lib-tools">
<div class="md-search">${ic('search')}<input type="text" id="md-lib-search" placeholder="Поиск: название, ID, жанр…" aria-label="Поиск по библиотеке"></div>
<div class="md-sort" id="md-sort" data-value="${sort}">
<button class="md-sort-btn" id="md-sort-btn" type="button" aria-haspopup="listbox" aria-expanded="false" aria-label="Сортировка">
<span id="md-sort-val">${esc(sortLabel)}</span>
<span class="md-sort-caret" aria-hidden="true"></span>
</button>
<div class="md-sort-pop" id="md-sort-pop" role="listbox" aria-label="Сортировка" hidden>${sortOpts}
</div>
</div>
</div>
<div class="md-segment" role="group" aria-label="Категория библиотеки">
<button class="md-seg-btn ${cat === 'game' ? 'is-active' : ''}" type="button" data-md-cat="game" aria-pressed="${cat === 'game'}">${ic('alert_game')} Игры</button>
<button class="md-seg-btn ${cat === 'series' ? 'is-active' : ''}" type="button" data-md-cat="series" aria-pressed="${cat === 'series'}">${ic('alert_movie')} Кино и сериалы</button>
</div>
</header>
<div class="md-lib-scroll">
<div class="md-lib-grid" id="md-lib-grid">
<div class="md-lib-card md-lib-create-card" id="md-lib-create-card" role="button" tabindex="0" title="Создать свою карточку: игра или кино, обложка, цвет">
<span class="md-lib-cover"><span class="md-lib-create-ic">${ic('plus')}</span></span>
<span class="md-lib-body">
<span class="md-lib-title">Своя карточка</span>
<span class="md-lib-meta">Игра или кино · обложка · цвет</span>
</span>
</div>
</div>
<div class="md-lib-empty is-hidden" id="md-lib-empty">
${ic('search')}
<div class="md-lib-empty-title">Ничего не найдено</div>
<div class="md-lib-empty-sub">Попробуйте другой запрос — или создайте свою карточку с этим названием.</div>
<div class="md-lib-empty-btns">
<button class="md-btn md-btn-accent is-hidden" id="md-lib-create-empty" type="button">${ic('plus')} <span id="md-lib-create-empty-label">Создать карточку</span></button>
<button class="md-btn md-btn-ghost" id="md-lib-reset" type="button">${ic('sync')} Сбросить поиск</button>
</div>
</div>
</div>
</section>
</div>
<div class="md-toasts" id="md-toasts"></div>
</div>`;
}