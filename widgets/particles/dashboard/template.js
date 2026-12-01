/* ФАЙЛ: widgets/particles/dashboard/template.js — v1 (разметка дашборда неоновых частиц) */
import {
  ic, esc, TARGETS, PRESETS, COMMANDS, LIMITS,
  particlesOf, particlesEnabled, clampInt, clampNum, normalizeHex
} from './constants.js';

function slider(id, key, label, value, unit, min, max, step) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const shown = step < 1 ? Number(value).toFixed(1) : value;
  return `
<div class="pt-slider" id="${id}-row">
<span class="pt-slider-name">${esc(label)}</span>
<input type="range" id="${id}" data-pt-key="${key}" min="${min}" max="${max}" step="${step}" value="${value}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="${esc(label)}">
<span class="pt-slider-val" id="${id}-val">${shown}${unit}</span>
</div>`;
}

export function renderTemplate(state) {
  const c = particlesOf(state);
  const enabled = particlesEnabled(c);
  const count = clampInt(c.count, LIMITS.count[0], LIMITS.count[1], 30);
  const distance = clampInt(c.distance, LIMITS.distance[0], LIMITS.distance[1], 80);
  const speed = clampNum(c.speed, LIMITS.speed[0], LIMITS.speed[1], 0.2);
  const size = clampInt(c.size, LIMITS.size[0], LIMITS.size[1], 100);
  const glow = clampInt(c.glow, LIMITS.glow[0], LIMITS.glow[1], 60);
  const links = clampInt(c.links, LIMITS.links[0], LIMITS.links[1], 40);
  const twinkle = clampInt(c.twinkle, LIMITS.twinkle[0], LIMITS.twinkle[1], 50);
  const interactive = c.interactive === undefined ? true : (c.interactive === true || String(c.interactive) === 'true');
  const duo = c.duo === undefined ? false : (c.duo === true || String(c.duo) === 'true');
  const color = normalizeHex(c.color, '#ff007f');
  const color2 = normalizeHex(c.color2, '#00e5ff');

  const targets = TARGETS.map(t => `
<button class="pt-seg-btn ${t.id === 'all' ? 'is-active' : ''}" type="button" data-pt-act="target" data-arg="${t.id}" aria-pressed="${t.id === 'all'}" title="${esc(t.title)}">${esc(t.label)}</button>`).join('');
  const presets = PRESETS.map(p => `
<button class="pt-preset" type="button" data-pt-act="preset" data-arg="${p.id}" title="${esc(p.label)}: ${p.color} → ${p.color2}">
<span class="pt-preset-swatch" style="background:linear-gradient(135deg, ${p.color}, ${p.color2});"></span>
<span class="pt-preset-label">${esc(p.label)}</span>
</button>`).join('');
  const chips = COMMANDS.map(i => `
<button class="pt-chip" type="button" data-pt-act="copy" data-arg="${esc(i.copy)}" title="${esc(i.title)}">
<span class="pt-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');

  return `
<div class="pt-main" id="pt-main">
<section class="pt-card card">
<header class="pt-head">
<div class="pt-head-left">
<h3 class="pt-title">${ic('logo')} Неоновые частицы</h3>
<span class="pt-badge" id="pt-badge-server">СЕРВЕР</span>
<span class="pt-badge" id="pt-badge-state">НА ЭКРАНЕ</span>
<span class="pt-badge" id="pt-badge-source">СИГНАЛ</span>
<span class="pt-badge" id="pt-badge-count">0 ЧАСТИЦ</span>
<span class="pt-badge" id="pt-badge-fps">0 FPS</span>
</div>
<div class="pt-head-right">
<label class="pt-toggle pt-toggle-head" title="Мастер-выключатель: выключенные частицы не рисуются и не тратят CPU">
<span>ЧАСТИЦЫ ВКЛ.</span>
<input type="checkbox" id="pt-master" data-pt-key="enabled" ${enabled ? 'checked' : ''}>
<div class="pt-track"></div>
</label>
<button class="pt-btn pt-btn-primary pt-btn-sm" type="button" data-pt-act="obs-fix" id="pt-obs-fix" title="Создать источник в OBS, добавить на все сцены, включить видимость и сбросить кэш">${ic('plus')} Починить источник</button>
<button class="pt-btn pt-btn-ghost pt-btn-sm" type="button" data-pt-act="obs-refresh" id="pt-obs-refresh" title="Сбросить кэш и перезагрузить источник частиц в OBS">${ic('sync')} Перезагрузить</button>
<button class="pt-icon-btn" type="button" data-pt-act="refresh" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="pt-diag" id="pt-diag">Проверяю связь…</div>
<div class="pt-roster" id="pt-roster"></div>
<div class="pt-stage" id="pt-stage">
<div class="pt-stage-inner" id="pt-stage-inner">
<div class="pt-mock">
<span class="pt-mock-grid"></span>
<span class="pt-mock-cam"><em>CAM</em></span>
<span class="pt-mock-game"><em>ИГРОВОЙ ЗАХВАТ</em></span>
<span class="pt-mock-bar"></span>
</div>
<div class="pt-frame-host" id="pt-frame-host"></div>
</div>
<div class="pt-stage-loading" id="pt-stage-loading"><div class="pt-spinner"></div><span>Загружаю виджет…</span></div>
<div class="pt-stage-off is-hidden" id="pt-stage-off">
<div class="pt-stage-off-icon">${ic('noSignal')}</div>
<div class="pt-stage-off-title">Частицы выключены</div>
<div class="pt-stage-off-sub">Поле не рисуется и не тратит CPU. Настройки сохраняются.</div>
<button class="pt-btn pt-btn-primary" type="button" data-pt-act="show">${ic('power')} Показать на экране</button>
</div>
<div class="pt-stage-hud">
<span class="pt-hud-chip" id="pt-hud-count">0 ЧАСТИЦ</span>
<span class="pt-hud-chip" id="pt-hud-fps">0 FPS</span>
</div>
</div>
<div class="pt-now" id="pt-now">
<span class="pt-now-ic" id="pt-now-ic">${ic('logo')}</span>
<span class="pt-now-body">
<span class="pt-now-label">Сейчас в кадре</span>
<span class="pt-now-title" id="pt-now-title">Поле не активно</span>
<span class="pt-now-meta" id="pt-now-meta">Включите мастер-тумблер или дождитесь сигнала из OBS</span>
</span>
<span class="pt-now-side">
<span class="pt-now-source" id="pt-now-source">НЕТ СИГНАЛА</span>
<button class="pt-btn pt-btn-ghost pt-btn-sm" type="button" data-pt-act="shock" id="pt-now-shock">${ic('target')} Ударная волна</button>
</span>
</div>
</section>
<div class="pt-grid">
<div class="pt-col">
<section class="pt-panel" id="pt-lab">
<div class="pt-panel-head">
<span class="pt-label">Лаборатория поля</span>
<span class="pt-note">Действия уходят по выбранному адресату. Всплеск добавляет временные частицы, волна расталкивает поле.</span>
</div>
<div class="pt-target">
<span class="pt-slider-name">Куда слать действия</span>
<div class="pt-seg" role="group" aria-label="Адресат действий">${targets}</div>
</div>
<div class="pt-lab-actions">
<button class="pt-btn pt-btn-primary pt-grow" type="button" data-pt-act="burst">${ic('plus')} Всплеск +12</button>
<button class="pt-btn pt-btn-ghost" type="button" data-pt-act="shock" title="Растолкать частицы от центра">${ic('target')} Волна</button>
<button class="pt-btn pt-btn-ghost" type="button" data-pt-act="reseed" title="Пересобрать позиции частиц">${ic('shuffle')} Пересобрать</button>
</div>
<div class="pt-note" id="pt-lab-note">Частицы рисуются на прозрачном фоне поверх сцены. В превью поле реагирует на курсор.</div>
</section>
<section class="pt-panel" id="pt-settings">
<div class="pt-panel-head">
<span class="pt-label">Оформление и поведение</span>
<span class="pt-note">Применяется на лету — в превью и в OBS.</span>
</div>
<div class="pt-stepper">
<span class="pt-slider-name">Количество</span>
<div class="pt-stepper-box">
<button class="pt-mini-btn" type="button" data-pt-act="count-minus" id="pt-count-minus" aria-label="Уменьшить количество">${ic('minus')}</button>
<span class="pt-stepper-val" id="pt-count-val">${count}</span>
<button class="pt-mini-btn" type="button" data-pt-act="count-plus" id="pt-count-plus" aria-label="Увеличить количество">${ic('plus')}</button>
</div>
<span class="pt-unit">шт</span>
</div>
${slider('pt-distance', 'distance', 'Длина связей', distance, 'px', LIMITS.distance[0], LIMITS.distance[1], 1)}
${slider('pt-speed', 'speed', 'Скорость', speed, '×', LIMITS.speed[0], LIMITS.speed[1], 0.1)}
${slider('pt-size', 'size', 'Размер', size, '%', LIMITS.size[0], LIMITS.size[1], 1)}
${slider('pt-glow', 'glow', 'Свечение', glow, '%', LIMITS.glow[0], LIMITS.glow[1], 1)}
${slider('pt-links', 'links', 'Яркость связей', links, '%', LIMITS.links[0], LIMITS.links[1], 1)}
${slider('pt-twinkle', 'twinkle', 'Мерцание', twinkle, '%', LIMITS.twinkle[0], LIMITS.twinkle[1], 1)}
<label class="pt-toggle">
<span>Реакция на курсор<em class="pt-toggle-note">частицы разлетаются от указателя в превью</em></span>
<input type="checkbox" id="pt-interactive" data-pt-key="interactive" ${interactive ? 'checked' : ''}>
<div class="pt-track"></div>
</label>
<label class="pt-toggle">
<span>Двухцветная палитра<em class="pt-toggle-note">плавный переход между двумя цветами</em></span>
<input type="checkbox" id="pt-duo" data-pt-key="duo" ${duo ? 'checked' : ''}>
<div class="pt-track"></div>
</label>
<div class="pt-color-row">
<span>Основной цвет</span>
<span class="pt-hex" id="pt-color-hex">${esc(color)}</span>
<input type="color" class="pt-color" id="pt-color" data-pt-key="color" value="${esc(color)}" aria-label="Основной цвет">
<button class="pt-mini-btn" type="button" data-pt-act="brand" title="Вернуть фирменный розовый">${ic('sync')}</button>
</div>
<div class="pt-color-row ${duo ? '' : 'is-disabled'}" id="pt-color2-row">
<span>Второй цвет (duo)</span>
<span class="pt-hex" id="pt-color2-hex">${esc(color2)}</span>
<input type="color" class="pt-color" id="pt-color2" data-pt-key="color2" value="${esc(color2)}" aria-label="Второй цвет" ${duo ? '' : 'disabled'}>
</div>
<div class="pt-block">
<span class="pt-label">Палитры</span>
<div class="pt-presets">${presets}</div>
</div>
<div class="pt-actions">
<button class="pt-btn pt-btn-ghost" type="button" data-pt-act="random">${ic('shuffle')} Случайный стиль</button>
<button class="pt-btn pt-btn-danger" type="button" data-pt-act="reset">${ic('trash')} Сбросить виджет</button>
</div>
<div class="pt-cmds">
<div class="pt-cmds-head">${ic('twitch')} <span>Команды модераторов — клик копирует</span></div>
<div class="pt-chips">${chips}</div>
</div>
</section>
</div>
<div class="pt-col">
<section class="pt-log-panel" id="pt-log-panel">
<header class="pt-log-head">
<div class="pt-log-top">
<span>Живой журнал</span>
<span class="pt-badge" id="pt-log-count">0</span>
</div>
<div class="pt-log-stats">
<div class="pt-stat"><span class="pt-stat-val" id="pt-stat-bursts">0</span><span class="pt-stat-name">всплесков</span></div>
<div class="pt-stat"><span class="pt-stat-val" id="pt-stat-shocks">0</span><span class="pt-stat-name">волн</span></div>
<div class="pt-stat"><span class="pt-stat-val" id="pt-stat-added">0</span><span class="pt-stat-name">частиц добавлено</span></div>
</div>
</header>
<div class="pt-log-scroll" id="pt-log-scroll">
<div class="pt-log" id="pt-log"></div>
<div class="pt-log-empty" id="pt-log-empty">
${ic('logo')}
<div class="pt-log-empty-title">Журнал пуст</div>
<div class="pt-log-empty-sub">Отправьте всплеск или волну из лаборатории — здесь появятся события поля.</div>
</div>
</div>
<footer class="pt-log-foot">
<span class="pt-log-note">Локально, последние 60 записей.</span>
<div class="pt-log-btns">
<button class="pt-mini-btn" type="button" data-pt-act="log-pause" id="pt-log-pause" title="Приостановить запись">${ic('pause')}</button>
<button class="pt-mini-btn is-danger" type="button" data-pt-act="log-clear" id="pt-log-clear" title="Очистить журнал">${ic('trash')}</button>
</div>
</footer>
</section>
<section class="pt-panel pt-info">
<div class="pt-panel-head"><span class="pt-label">Как это работает</span></div>
<ul class="pt-info-list">
<li><b>Созвездия.</b> Частицы дрейфуют и соединяются линиями, когда оказываются ближе «длины связей». Чем больше плотность — тем гуще сеть.</li>
<li><b>Производительность.</b> Спрайты частиц pre-rendered, линии рисуются батчами по прозрачности. При выключении цикл rAF полностью останавливается — 0% CPU.</li>
<li><b>Интерактив.</b> В превью частицы разлетаются от курсора, клик рождает ударную волну. В OBS курсора нет — поле живёт само.</li>
<li><b>Слои.</b> Частицы лежат в самом низу сцены (фон), поверх них камера, чат и алерты. Жёсткий лимит — 160 частиц одновременно.</li>
</ul>
</section>
</div>
</div>
<div class="pt-toasts" id="pt-toasts"></div>
</div>`;
}