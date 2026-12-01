/* ФАЙЛ: widgets/shoutout/dashboard/template.js — v2 (+ починка и перезагрузка источника OBS, диагностика, реестр) */
import {
  ic, esc, TARGETS, PRESETS, COMMANDS, LIMITS, QUEUE_MAX,
  shoutoutOf, durationOf, soundOnOf, volumeOf
} from './constants.js';

function slider(id, key, label, value, unit, min, max) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return `
<div class="so-slider" id="${id}-row">
<span class="so-slider-name">${esc(label)}</span>
<input type="range" id="${id}" data-so-key="${key}" min="${min}" max="${max}" step="1" value="${value}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="${esc(label)}">
<span class="so-slider-val" id="${id}-val">${value}${unit}</span>
</div>`;
}

export function renderTemplate(state) {
  const c = shoutoutOf(state);
  const duration = durationOf(c);
  const soundOn = soundOnOf(c);
  const volume = volumeOf(c);

  const targets = TARGETS.map(t => `
<button class="so-seg-btn ${t.id === 'preview' ? 'is-active' : ''}" type="button" data-so-act="target" data-arg="${t.id}" aria-pressed="${t.id === 'preview'}" title="${esc(t.title)}">${esc(t.label)}</button>`).join('');

  const presets = PRESETS.map(p => `
<button class="so-preset" type="button" data-so-act="preset" data-arg="${p.id}" title="Показать ${esc(p.user)}">${esc(p.label)}</button>`).join('');

  const chips = COMMANDS.map(i => `
<button class="so-chip" type="button" data-so-act="copy" data-arg="${esc(i.copy)}" title="${esc(i.title)}">
<span class="so-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');

  return `
<div class="so-main" id="so-main">
<section class="so-card card">
<header class="so-head">
<div class="so-head-left">
<h3 class="so-title">${ic('globe')} Реклама стримера</h3>
<span class="so-badge" id="so-badge-server">СЕРВЕР</span>
<span class="so-badge" id="so-badge-state">ОЖИДАНИЕ</span>
<span class="so-badge" id="so-badge-source">СИГНАЛ</span>
<span class="so-badge" id="so-badge-queue">ОЧЕРЕДЬ 0</span>
</div>
<div class="so-head-right">
<button class="so-btn so-btn-primary so-btn-sm" type="button" data-so-act="obs-fix" id="so-obs-fix" title="Создать источник в OBS, добавить на все сцены, поднять наверх, включить видимость и сбросить кэш">${ic('plus')} Починить источник</button>
<button class="so-btn so-btn-ghost so-btn-sm" type="button" data-so-act="obs-refresh" id="so-obs-refresh" title="Сбросить кэш и перезагрузить источник рекламы в OBS">${ic('sync')} Перезагрузить</button>
<button class="so-icon-btn" type="button" data-so-act="refresh" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="so-diag" id="so-diag">Проверяю связь…</div>
<div class="so-roster" id="so-roster"></div>
<div class="so-stage" id="so-stage">
<div class="so-stage-inner" id="so-stage-inner">
<div class="so-mock">
<span class="so-mock-grid"></span>
<span class="so-mock-cam"><em>CAM</em></span>
<span class="so-mock-game"><em>ИГРОВОЙ ЗАХВАТ</em></span>
<span class="so-mock-bar"></span>
</div>
<div class="so-frame-host" id="so-frame-host"></div>
</div>
<div class="so-stage-loading" id="so-stage-loading"><div class="so-spinner"></div><span>Загружаю виджет…</span></div>
<div class="so-stage-hud">
<span class="so-hud-chip" id="so-hud-state">ОЖИДАНИЕ</span>
<span class="so-hud-chip" id="so-hud-queue">ОЧЕРЕДЬ: 0</span>
</div>
</div>
<div class="so-now" id="so-now">
<span class="so-now-ic" id="so-now-ic">
<img id="so-now-avatar" alt="">
<span class="so-now-initials" id="so-now-initials">—</span>
</span>
<span class="so-now-body">
<span class="so-now-label">Сейчас на экране</span>
<span class="so-now-title" id="so-now-title">Никого не рекламируем</span>
<span class="so-now-meta" id="so-now-meta">Отправьте рекомендацию из лаборатории ниже</span>
</span>
<span class="so-now-side">
<span class="so-now-source" id="so-now-source">НЕТ СИГНАЛА</span>
<span class="so-now-btns">
<button class="so-btn so-btn-ghost so-btn-sm" type="button" data-so-act="skip" id="so-skip">${ic('skip')} Пропустить</button>
<button class="so-btn so-btn-danger so-btn-sm" type="button" data-so-act="clear-queue" id="so-clear-queue">${ic('trash')} Очистить очередь</button>
</span>
</span>
</div>
</section>
<div class="so-grid">
<div class="so-col">
<section class="so-panel" id="so-lab">
<div class="so-panel-head">
<span class="so-label">Лаборатория рекомендации</span>
<span class="so-note">«Показать» — по выбранному адресату. «Тест в OBS» — сразу на стрим.</span>
</div>
<div class="so-presets">${presets}</div>
<label class="so-field">
<span class="so-field-label">Ник канала Twitch</span>
<input type="text" class="so-input" id="so-lab-user" value="ksusha__sher" maxlength="28" placeholder="например buster" aria-label="Ник канала">
</label>
<div class="so-target">
<span class="so-slider-name">Куда слать «Показать»</span>
<div class="so-seg" role="group" aria-label="Адресат рекомендации">${targets}</div>
</div>
<div class="so-lab-actions">
<button class="so-btn so-btn-primary so-grow" type="button" data-so-act="send">${ic('play')} Показать</button>
<button class="so-btn so-btn-ghost" type="button" data-so-act="send-obs" title="Отправить рекомендацию прямо в OBS">${ic('obs')} Тест в OBS</button>
</div>
<div class="so-note" id="so-lab-note">Звук: data/sounds/shoutout.mp3 · Enter — быстрая отправка.</div>
</section>
<section class="so-panel" id="so-settings">
<div class="so-panel-head">
<span class="so-label">Оформление и поведение</span>
<span class="so-note">Применяется на лету — в превью и в OBS.</span>
</div>
${slider('so-duration', 'duration', 'Длительность', duration, ' с', LIMITS.duration[0], LIMITS.duration[1])}
<label class="so-toggle">
<span>Звук рекомендации<em class="so-toggle-note">файл data/sounds/shoutout.mp3</em></span>
<input type="checkbox" id="so-sound" data-so-key="soundEnabled" ${soundOn ? 'checked' : ''}>
<div class="so-track"></div>
</label>
${slider('so-volume', 'volume', 'Громкость', volume, '%', LIMITS.volume[0], LIMITS.volume[1])}
<div class="so-actions">
<button class="so-btn so-btn-danger" type="button" data-so-act="reset">${ic('trash')} Сбросить виджет</button>
</div>
<div class="so-cmds">
<div class="so-cmds-head">${ic('twitch')} <span>Команды модераторов — клик копирует</span></div>
<div class="so-chips">${chips}</div>
</div>
</section>
</div>
<div class="so-col">
<section class="so-log-panel" id="so-log-panel">
<header class="so-log-head">
<div class="so-log-top">
<span>Живой журнал</span>
<span class="so-badge" id="so-log-count">0</span>
</div>
<div class="so-log-stats">
<div class="so-stat"><span class="so-stat-val" id="so-stat-total">0</span><span class="so-stat-name">всего</span></div>
<div class="so-stat"><span class="so-stat-val" id="so-stat-uniq">0</span><span class="so-stat-name">каналов</span></div>
<div class="so-stat"><span class="so-stat-val" id="so-stat-queue">0</span><span class="so-stat-name">в очереди</span></div>
</div>
</header>
<div class="so-log-scroll" id="so-log-scroll">
<div class="so-log" id="so-log"></div>
<div class="so-log-empty" id="so-log-empty">
${ic('globe')}
<div class="so-log-empty-title">Журнал пуст</div>
<div class="so-log-empty-sub">Отправьте рекомендацию из лаборатории или дождитесь команды !so — здесь появятся каналы.</div>
</div>
</div>
<footer class="so-log-foot">
<span class="so-log-note">Локально, последние 60 записей.</span>
<div class="so-log-btns">
<button class="so-mini-btn" type="button" data-so-act="log-pause" id="so-log-pause" title="Приостановить запись">${ic('pause')}</button>
<button class="so-mini-btn is-danger" type="button" data-so-act="log-clear" id="so-log-clear" title="Очистить журнал">${ic('trash')}</button>
</div>
</footer>
</section>
<section class="so-panel so-info">
<div class="so-panel-head"><span class="so-label">Как это работает</span></div>
<ul class="so-info-list">
<li><b>Данные канала.</b> Аватар, цвет, фолловеры и категория берутся с api.ivr.fi. Если API недоступен, карточка всё равно выходит в эфир — с инициалами и цветом из ника.</li>
<li><b>Очередь.</b> До ${QUEUE_MAX} рекомендаций подряд; повторный ник, пока он в очереди или на экране, отбрасывается.</li>
<li><b>Звук.</b> Живые команды !so озвучивает только OBS, тесты из лаборатории — и превью, и OBS.</li>
<li><b>Не видно в OBS?</b> Нажмите «Перезагрузить» (сброс кэша после обновления файлов), затем «Тест в OBS». Если источника нет — «Починить источник».</li>
</ul>
</section>
</div>
</div>
<div class="so-toasts" id="so-toasts"></div>
</div>`;
}