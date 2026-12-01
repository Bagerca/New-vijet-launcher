/* ФАЙЛ: widgets/blur/dashboard/template.js — v1 (разметка дашборда приватного режима: hero-пульт, стенд, оформление) */
import {
  ic, esc, PRESETS, COMMANDS, COVERAGE, TITLE_MAX, SUB_MAX, BRAND_ACCENT,
  normalizeHex, blurOf, blurEnabled, blurTitle, blurSubtitle
} from './constants.js';

export function renderTemplate(state) {
  const c = blurOf(state);
  const enabled = blurEnabled(c);
  const title = blurTitle(c);
  const subtitle = blurSubtitle(c);
  const accent = normalizeHex(c.accentColor, BRAND_ACCENT);

  const presets = PRESETS.map(p => `
<button class="bl-preset ${p.color === accent ? 'is-active' : ''}" type="button" data-bl-act="preset" data-arg="${p.id}" style="--preset-accent:${p.color}" title="${esc(p.label)} ${p.color}" aria-pressed="${p.color === accent}">
<span class="bl-preset-swatch"></span>
<span class="bl-preset-label">${esc(p.label)}</span>
</button>`).join('');

  const chips = COMMANDS.map(i => `
<button class="bl-chip" type="button" data-bl-act="copy" data-arg="${esc(i.copy)}" title="${esc(i.title)}">
<span class="bl-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');

  const coverage = COVERAGE.map(row => `
<div class="bl-cov-row">
<span class="bl-cov-scene">${esc(row.scene)}</span>
<span class="bl-cov-line"><b>Скрывает:</b> ${esc(row.hides)}</span>
<span class="bl-cov-line"><b>Остаётся:</b> ${esc(row.stays)}</span>
</div>`).join('');

  return `
<div class="bl-main" id="bl-main">
<section class="bl-card card">
<header class="bl-head">
<div class="bl-head-left">
<h3 class="bl-title">${ic('lock')} Приватный режим</h3>
<span class="bl-badge" id="bl-badge-server">СЕРВЕР</span>
<span class="bl-badge" id="bl-badge-mode">РЕЖИМ</span>
<span class="bl-badge" id="bl-badge-source">СИГНАЛ</span>
</div>
<div class="bl-head-right">
<button class="bl-icon-btn" id="bl-refresh" type="button" data-bl-act="refresh" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="bl-stage" id="bl-stage">
<div class="bl-stage-inner" id="bl-stage-inner">
<div class="bl-mock">
<span class="bl-mock-grid"></span>
<span class="bl-mock-cam"><em>CAM</em></span>
<span class="bl-mock-game"><em>ИГРОВОЙ ЗАХВАТ</em></span>
<span class="bl-mock-bar"></span>
</div>
<div class="bl-frame-host" id="bl-frame-host"></div>
</div>
<div class="bl-stage-loading" id="bl-stage-loading"><div class="bl-spinner"></div><span>Загружаю виджет…</span></div>
<div class="bl-stage-hud"><span class="bl-hud-chip" id="bl-hud-state">ЭФИР ОТКРЫТ</span></div>
</div>
<div class="bl-now" id="bl-now" style="--now-accent:${esc(accent)};">
<span class="bl-now-ic" id="bl-now-ic">${enabled ? ic('lock') : ic('eye')}</span>
<span class="bl-now-body">
<span class="bl-now-label">Сейчас на экране</span>
<span class="bl-now-title" id="bl-now-title">${esc(enabled ? (title || 'Без заголовка') : 'Эфир открыт')}</span>
<span class="bl-now-meta" id="bl-now-meta">${esc(enabled ? (subtitle || 'Без подзаголовка') : 'Заглушка выключена — сцена видна зрителям')}</span>
</span>
<span class="bl-now-side">
<span class="bl-now-source" id="bl-now-source">НЕТ СИГНАЛА</span>
</span>
</div>
</section>
<section class="bl-panel bl-hero-panel">
<div class="bl-panel-head">
<span class="bl-label">Пульт приватности</span>
<span class="bl-note">Аварийный рубильник: одно нажатие — и сцена закрыта.</span>
</div>
<button class="bl-hero ${enabled ? 'is-on' : ''}" id="bl-hero" type="button" data-bl-act="toggle" aria-pressed="${enabled}" title="${enabled ? 'Вернуть эфир — убрать заглушку' : 'Скрыть экран приватной заглушкой'}">
<span class="bl-hero-ic" id="bl-hero-ic" data-state="${enabled}">${enabled ? ic('eye') : ic('lock')}</span>
<span class="bl-hero-copy">
<span class="bl-hero-title" id="bl-hero-title">${enabled ? 'ВЕРНУТЬ ЭФИР' : 'СКРЫТЬ ЭКРАН'}</span>
<span class="bl-hero-sub" id="bl-hero-sub">${enabled ? 'Заглушка на экране. Нажмите, чтобы вернуть трансляцию' : 'Один клик — и зрители увидят заглушку вместо сцены'}</span>
</span>
<span class="bl-hero-key">!blur</span>
</button>
<div class="bl-hero-note" id="bl-hero-note">${enabled ? 'Экран закрыт для зрителей. Вернуть эфир: кнопка выше или команда !blur off.' : 'Команда из чата: !blur on (алиас !блюр). Состояние синхронизируется с OBS мгновенно.'}</div>
</section>
<div class="bl-grid">
<section class="bl-panel">
<div class="bl-panel-head">
<span class="bl-label">Оформление заглушки</span>
<span class="bl-note">Применяется на лету — в превью и в OBS.</span>
</div>
<label class="bl-field">
<span class="bl-field-label">Заголовок <em class="bl-count" id="bl-title-count">${title.length}/${TITLE_MAX}</em></span>
<input type="text" class="bl-input" id="bl-title" data-bl-key="title" value="${esc(title)}" maxlength="${TITLE_MAX}" placeholder="ПРИВАТНЫЙ РЕЖИМ">
</label>
<label class="bl-field">
<span class="bl-field-label">Подзаголовок <em class="bl-count" id="bl-sub-count">${subtitle.length}/${SUB_MAX}</em></span>
<input type="text" class="bl-input" id="bl-subtitle" data-bl-key="subtitle" value="${esc(subtitle)}" maxlength="${SUB_MAX}" placeholder="Экран временно скрыт">
</label>
<div class="bl-color-row">
<span>Неоновый цвет</span>
<span class="bl-hex" id="bl-color-hex">${esc(accent)}</span>
<input type="color" class="bl-color" id="bl-color" data-bl-key="accentColor" value="${esc(accent)}" aria-label="Неоновый цвет заглушки">
<button class="bl-mini-btn" type="button" data-bl-act="brand" title="Вернуть фирменный розовый">${ic('sync')}</button>
</div>
<div class="bl-block">
<span class="bl-label">Пресеты</span>
<div class="bl-presets">${presets}</div>
</div>
<div class="bl-actions">
<button class="bl-btn bl-btn-danger" type="button" data-bl-act="reset">${ic('trash')} Сбросить виджет к настройкам по умолчанию</button>
</div>
<div class="bl-cmds">
<div class="bl-cmds-head">${ic('twitch')} <span>Команды чата для модераторов — клик копирует</span></div>
<div class="bl-chips">${chips}</div>
</div>
</section>
<section class="bl-panel bl-info">
<div class="bl-panel-head">
<span class="bl-label">Что накрывает заглушка</span>
</div>
<div class="bl-cov">${coverage}</div>
<ul class="bl-info-list">
<li><b>100% непрозрачность.</b> Всё, что лежит ниже заглушки в слоях, зрители не увидят.</li>
<li><b>Порядок слоёв</b> задаётся паком сцен («Авто-настройка OBS»). Дашборд его не меняет.</li>
<li><b>Стенд показывает настоящий виджет:</b> нажмите «Скрыть экран» — и мок сцены закроется неоновой сеткой.</li>
</ul>
</section>
</div>
<div class="bl-toasts" id="bl-toasts"></div>
</div>`;
}