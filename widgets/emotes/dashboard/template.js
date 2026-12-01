/* ФАЙЛ: widgets/emotes/dashboard/template.js — v1.1 (убран мёртвый код: неиспользуемый хелпер n()) */
import {
  ic, esc, MODES, TARGETS, PRESETS, COMMANDS, LIMITS,
  emotesOf, emotesEnabled, modeOf, clampInt
} from './constants.js';

function slider(id, key, label, value, unit, min, max) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return `
<div class="em-slider" id="${id}-row">
<span class="em-slider-name">${esc(label)}</span>
<input type="range" id="${id}" data-em-key="${key}" min="${min}" max="${max}" step="1" value="${value}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="${esc(label)}">
<span class="em-slider-val" id="${id}-val">${value}${unit}</span>
</div>`;
}

export function renderTemplate(state) {
  const c = emotesOf(state);
  const enabled = emotesEnabled(c);
  const mode = modeOf(c);
  const maxEmotes = clampInt(c.maxEmotes, LIMITS.maxEmotes[0], LIMITS.maxEmotes[1], 20);
  const size = clampInt(c.size, LIMITS.size[0], LIMITS.size[1], 100);
  const speed = clampInt(c.speed, LIMITS.speed[0], LIMITS.speed[1], 100);
  const glow = clampInt(c.glow, LIMITS.glow[0], LIMITS.glow[1], 60);
  const blur = clampInt(c.blur, LIMITS.blur[0], LIMITS.blur[1], 40);
  const sway = clampInt(c.sway, LIMITS.sway[0], LIMITS.sway[1], 60);
  const modes = MODES.map(m => `
<button class="em-seg-btn ${m.id === mode ? 'is-active' : ''}" type="button" data-em-set="mode" data-em-value="${m.id}" aria-pressed="${m.id === mode}" title="${esc(m.title)}">${esc(m.label)}</button>`).join('');
  const targets = TARGETS.map(t => `
<button class="em-seg-btn ${t.id === 'all' ? 'is-active' : ''}" type="button" data-em-act="target" data-arg="${t.id}" aria-pressed="${t.id === 'all'}" title="${esc(t.title)}">${esc(t.label)}</button>`).join('');
  const presets = PRESETS.map(p => `
<button class="em-preset" type="button" data-em-act="preset" data-arg="${p.id}">${esc(p.label)}</button>`).join('');
  const chips = COMMANDS.map(i => `
<button class="em-chip" type="button" data-em-act="copy" data-arg="${esc(i.copy)}" title="${esc(i.title)}">
<span class="em-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');
  return `
<div class="em-main" id="em-main">
<section class="em-card card">
<header class="em-head">
<div class="em-head-left">
<h3 class="em-title">${ic('flask')} Летящие смайлы</h3>
<span class="em-badge" id="em-badge-server">СЕРВЕР</span>
<span class="em-badge" id="em-badge-state">НА ЭКРАНЕ</span>
<span class="em-badge" id="em-badge-mode">РЕЖИМ</span>
<span class="em-badge" id="em-badge-source">СИГНАЛ</span>
<span class="em-badge" id="em-badge-active">0 В КАДРЕ</span>
</div>
<div class="em-head-right">
<label class="em-toggle em-toggle-head" title="Мастер-выключатель: выключенные смайлы не спавнятся">
<span>СМАЙЛЫ ВКЛ.</span>
<input type="checkbox" id="em-master" data-em-key="enabled" ${enabled ? 'checked' : ''}>
<div class="em-track"></div>
</label>
<button class="em-btn em-btn-primary em-btn-sm" type="button" data-em-act="obs-fix" id="em-obs-fix" title="Создать источник в OBS, добавить на все сцены, поднять наверх, включить видимость и сбросить кэш">${ic('plus')} Починить источник</button>
<button class="em-btn em-btn-ghost em-btn-sm" type="button" data-em-act="obs-refresh" id="em-obs-refresh" title="Сбросить кэш и перезагрузить источник смайлов в OBS">${ic('sync')} Перезагрузить</button>
<button class="em-icon-btn" type="button" data-em-act="refresh" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="em-diag" id="em-diag">Проверяю связь…</div>
<div class="em-roster" id="em-roster"></div>
<div class="em-stage" id="em-stage">
<div class="em-stage-inner" id="em-stage-inner">
<div class="em-mock">
<span class="em-mock-grid"></span>
<span class="em-mock-cam"><em>CAM</em></span>
<span class="em-mock-game"><em>ИГРОВОЙ ЗАХВАТ</em></span>
<span class="em-mock-bar"></span>
</div>
<div class="em-frame-host" id="em-frame-host"></div>
</div>
<div class="em-stage-loading" id="em-stage-loading"><div class="em-spinner"></div><span>Загружаю виджет…</span></div>
<div class="em-stage-off is-hidden" id="em-stage-off">
<div class="em-stage-off-icon">${ic('noSignal')}</div>
<div class="em-stage-off-title">Смайлы выключены</div>
<div class="em-stage-off-sub">Сообщения со смайлами обрабатываются, но на стриме ничего не летает.</div>
<button class="em-btn em-btn-primary" type="button" data-em-act="show">${ic('power')} Показать на экране</button>
</div>
<div class="em-stage-hud">
<span class="em-hud-chip" id="em-hud-mode">ПУЗЫРИ</span>
<span class="em-hud-chip" id="em-hud-active">0 В КАДРЕ</span>
</div>
</div>
<div class="em-now" id="em-now">
<span class="em-now-ic" id="em-now-ic">${ic('flask')}</span>
<span class="em-now-body">
<span class="em-now-label">Последний залп</span>
<span class="em-now-title" id="em-now-title">Ничего не летает</span>
<span class="em-now-meta" id="em-now-meta">Отправьте тест из лаборатории или дождитесь смайлов в чате</span>
</span>
<span class="em-now-side">
<span class="em-now-source" id="em-now-source">НЕТ СИГНАЛА</span>
<button class="em-btn em-btn-danger em-btn-sm" type="button" data-em-act="clear" id="em-clear">${ic('trash')} Очистить экран</button>
</span>
</div>
</section>
<div class="em-grid">
<div class="em-col">
<section class="em-panel" id="em-lab">
<div class="em-panel-head">
<span class="em-label">Лаборатория смайлов</span>
<span class="em-note">«Отправить» — по выбранному адресату. «Шторм» — пять залпов подряд.</span>
</div>
<div class="em-presets">${presets}</div>
<div class="em-target">
<span class="em-slider-name">Куда слать «Отправить»</span>
<div class="em-seg" role="group" aria-label="Адресат теста">${targets}</div>
</div>
<div class="em-lab-actions">
<button class="em-btn em-btn-primary em-grow" type="button" data-em-act="send">${ic('play')} Отправить Kappa ×6</button>
<button class="em-btn em-btn-ghost" type="button" data-em-act="storm" title="Пять разных залпов подряд">${ic('queue')} Шторм ×5</button>
</div>
<div class="em-note" id="em-lab-note">Смайлы берутся из чата автоматически (нативные Twitch + 7TV/BTTV/FFZ).</div>
</section>
<section class="em-panel" id="em-settings">
<div class="em-panel-head">
<span class="em-label">Оформление и поведение</span>
<span class="em-note">Применяется на лету — в превью и в OBS.</span>
</div>
<div class="em-block">
<span class="em-label">Режим анимации</span>
<div class="em-seg" role="group" aria-label="Режим анимации">${modes}</div>
</div>
<div class="em-stepper">
<span class="em-slider-name">Смайлов за сообщение</span>
<div class="em-stepper-box">
<button class="em-mini-btn" type="button" data-em-act="max-minus" id="em-max-minus" aria-label="Уменьшить лимит">${ic('minus')}</button>
<span class="em-stepper-val" id="em-max-val">${maxEmotes}</span>
<button class="em-mini-btn" type="button" data-em-act="max-plus" id="em-max-plus" aria-label="Увеличить лимит">${ic('plus')}</button>
</div>
<span class="em-unit">шт</span>
</div>
${slider('em-size', 'size', 'Размер', size, '%', LIMITS.size[0], LIMITS.size[1])}
${slider('em-speed', 'speed', 'Скорость', speed, '%', LIMITS.speed[0], LIMITS.speed[1])}
${slider('em-glow', 'glow', 'Свечение', glow, '%', LIMITS.glow[0], LIMITS.glow[1])}
${slider('em-blur', 'blur', 'Глубина резкости', blur, '%', LIMITS.blur[0], LIMITS.blur[1])}
${slider('em-sway', 'sway', 'Амплитуда качки', sway, '%', LIMITS.sway[0], LIMITS.sway[1])}
<div class="em-actions">
<button class="em-btn em-btn-ghost" type="button" data-em-act="random">${ic('shuffle')} Случайный стиль</button>
<button class="em-btn em-btn-danger" type="button" data-em-act="reset">${ic('trash')} Сбросить виджет</button>
</div>
<div class="em-cmds">
<div class="em-cmds-head">${ic('twitch')} <span>Команды модераторов — клик копирует</span></div>
<div class="em-chips">${chips}</div>
</div>
</section>
</div>
<div class="em-col">
<section class="em-log-panel" id="em-log-panel">
<header class="em-log-head">
<div class="em-log-top">
<span>Живой журнал</span>
<span class="em-badge" id="em-log-count">0</span>
</div>
<div class="em-log-stats">
<div class="em-stat"><span class="em-stat-val" id="em-stat-bursts">0</span><span class="em-stat-name">залпов</span></div>
<div class="em-stat"><span class="em-stat-val" id="em-stat-total">0</span><span class="em-stat-name">смайлов</span></div>
<div class="em-stat"><span class="em-stat-val" id="em-stat-max">0</span><span class="em-stat-name">макс. залп</span></div>
</div>
</header>
<div class="em-log-scroll" id="em-log-scroll">
<div class="em-log" id="em-log"></div>
<div class="em-log-empty" id="em-log-empty">
${ic('flask')}
<div class="em-log-empty-title">Журнал пуст</div>
<div class="em-log-empty-sub">Отправьте тест или дождитесь смайлов в чате — здесь появятся залпы.</div>
</div>
</div>
<footer class="em-log-foot">
<span class="em-log-note">Локально, последние 60 записей.</span>
<div class="em-log-btns">
<button class="em-mini-btn" type="button" data-em-act="log-pause" id="em-log-pause" title="Приостановить запись">${ic('pause')}</button>
<button class="em-mini-btn is-danger" type="button" data-em-act="log-clear" id="em-log-clear" title="Очистить журнал">${ic('trash')}</button>
</div>
</footer>
</section>
<section class="em-panel em-info">
<div class="em-panel-head"><span class="em-label">Как это работает</span></div>
<ul class="em-info-list">
<li><b>Источник.</b> Смайлы вытаскиваются из каждого сообщения чата: нативные Twitch и сторонние 7TV / BTTV / FFZ.</li>
<li><b>Лимиты.</b> Не больше «смайлов за сообщение» за раз и не больше 100 одновременно на экране — защита OBS от перегрузки.</li>
<li><b>Режимы.</b> «Пузыри» плавно всплывают снизу, «Фонтан» взрывается из центра. Размер, скорость, свечение, резкость и качка крутятся живьём.</li>
<li><b>Слои.</b> Смайлы летят поверх чата и плеера; алерты и shoutout остаются выше них.</li>
</ul>
</section>
</div>
</div>
<div class="em-toasts" id="em-toasts"></div>
</div>`;
}