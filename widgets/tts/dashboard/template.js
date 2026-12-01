/* ФАЙЛ: widgets/tts/dashboard/template.js — v2 (+ выбор движка и аудио-голоса; адресат по умолчанию «Везде») */
import {
  ic, esc, TARGETS, PRESETS, COMMANDS, ACCENTS, LIMITS, BRAND_ACCENT, ENGINES, AUDIO_VOICES,
  normalizeHex, ttsOf, ttsEnabled, engineOf, voiceOf, clampInt, clampNum
} from './constants.js';

function slider(id, key, label, value, unit, min, max, step) {
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const shown = step < 1 ? Number(value).toFixed(1) : value;
  return `
<div class="tt-slider" id="${id}-row">
<span class="tt-slider-name">${esc(label)}</span>
<input type="range" id="${id}" data-tt-key="${key}" min="${min}" max="${max}" step="${step}" value="${value}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="${esc(label)}">
<span class="tt-slider-val" id="${id}-val">${shown}${unit}</span>
</div>`;
}

export function renderTemplate(state) {
  const c = ttsOf(state);
  const enabled = ttsEnabled(c);
  const volume = clampInt(c.volume, LIMITS.volume[0], LIMITS.volume[1], 100);
  const maxLength = clampInt(c.maxLength, LIMITS.maxLength[0], LIMITS.maxLength[1], 150);
  const pitch = clampNum(c.pitch, LIMITS.pitch[0], LIMITS.pitch[1], 1);
  const rate = clampNum(c.rate, LIMITS.rate[0], LIMITS.rate[1], 1.1);
  const queueMax = clampInt(c.queueMax, LIMITS.queueMax[0], LIMITS.queueMax[1], 8);
  const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
  const engine = engineOf(c);
  const voice = voiceOf(c);
  const showVisual = c.showVisual === undefined ? true : (c.showVisual === true || String(c.showVisual) === 'true');
  const filterLinks = c.filterLinks === undefined ? true : (c.filterLinks === true || String(c.filterLinks) === 'true');
  const voicesRaw = typeof c.customVoices === 'string' ? c.customVoices : JSON.stringify(c.customVoices || {});

  const targets = TARGETS.map(t => `
<button class="tt-seg-btn ${t.id === 'all' ? 'is-active' : ''}" type="button" data-tt-act="target" data-arg="${t.id}" aria-pressed="${t.id === 'all'}" title="${esc(t.title)}">${esc(t.label)}</button>`).join('');
  const presets = PRESETS.map(p => `
<button class="tt-preset" type="button" data-tt-act="preset" data-arg="${p.id}" title="${esc(p.text)}">${esc(p.label)}</button>`).join('');
  const accents = ACCENTS.map(a => `
<button class="tt-accent ${a.color === accent ? 'is-active' : ''}" type="button" data-tt-act="accent" data-arg="${a.id}" style="--accent-swatch:${a.color}" title="${esc(a.label)} ${a.color}" aria-pressed="${a.color === accent}">
<span class="tt-accent-dot"></span><span>${esc(a.label)}</span>
</button>`).join('');
  const engineBtns = ENGINES.map(e => `
<button class="tt-seg-btn ${e.id === engine ? 'is-active' : ''}" type="button" data-tt-set="engine" data-tt-value="${e.id}" aria-pressed="${e.id === engine}" title="${esc(e.title)}">${esc(e.label)}</button>`).join('');
  const voiceOpts = AUDIO_VOICES.map(v => `<option value="${v.id}" ${v.id === voice ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
  const chips = COMMANDS.map(i => `
<button class="tt-chip" type="button" data-tt-act="copy" data-arg="${esc(i.copy)}" title="${esc(i.title)}">
<span class="tt-chip-ic">${ic('copy')}</span><code>${esc(i.cmd)}</code>
</button>`).join('');

  return `
<div class="tt-main" id="tt-main">
<section class="tt-card card">
<header class="tt-head">
<div class="tt-head-left">
<h3 class="tt-title">${ic('volume')} Озвучка чата</h3>
<span class="tt-badge" id="tt-badge-server">СЕРВЕР</span>
<span class="tt-badge" id="tt-badge-state">TTS</span>
<span class="tt-badge" id="tt-badge-queue">ОЧЕРЕДЬ 0</span>
<span class="tt-badge" id="tt-badge-source">СИГНАЛ</span>
</div>
<div class="tt-head-right">
<label class="tt-toggle tt-toggle-head" title="Мастер-выключатель: выключенный TTS не озвучивает и не копит очередь">
<span>TTS ВКЛ.</span>
<input type="checkbox" id="tt-master" data-tt-key="enabled" ${enabled ? 'checked' : ''}>
<div class="tt-track"></div>
</label>
<button class="tt-btn tt-btn-primary tt-btn-sm" type="button" data-tt-act="obs-fix" id="tt-obs-fix" title="Создать источник в OBS, добавить на все сцены, поднять наверх, включить видимость и сбросить кэш">${ic('plus')} Починить источник</button>
<button class="tt-btn tt-btn-ghost tt-btn-sm" type="button" data-tt-act="obs-refresh" id="tt-obs-refresh" title="Сбросить кэш и перезагрузить источник озвучки в OBS">${ic('sync')} Перезагрузить</button>
<button class="tt-icon-btn" type="button" data-tt-act="refresh" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="tt-diag" id="tt-diag">Проверяю связь…</div>
<div class="tt-roster" id="tt-roster"></div>
<div class="tt-stage" id="tt-stage">
<div class="tt-stage-inner" id="tt-stage-inner">
<div class="tt-mock">
<span class="tt-mock-grid"></span>
<span class="tt-mock-cam"><em>CAM</em></span>
<span class="tt-mock-game"><em>ИГРОВОЙ ЗАХВАТ</em></span>
<span class="tt-mock-bar"></span>
<span class="tt-mock-slot"><em>TTS · НИЖНИЙ ПРАВЫЙ УГОЛ</em></span>
</div>
<div class="tt-frame-host" id="tt-frame-host"></div>
</div>
<div class="tt-stage-loading" id="tt-stage-loading"><div class="tt-spinner"></div><span>Загружаю виджет…</span></div>
<div class="tt-stage-off is-hidden" id="tt-stage-off">
<div class="tt-stage-off-icon">${ic('volumeX')}</div>
<div class="tt-stage-off-title">Озвучка выключена</div>
<div class="tt-stage-off-sub">Фразы из чата не озвучиваются и не копятся в очередь. Настройки сохраняются.</div>
<button class="tt-btn tt-btn-primary" type="button" data-tt-act="show">${ic('power')} Включить TTS</button>
</div>
<div class="tt-stage-hud">
<span class="tt-hud-chip" id="tt-hud-voice">ГОЛОС: —</span>
<span class="tt-hud-chip" id="tt-hud-queue">ОЧЕРЕДЬ: 0</span>
</div>
</div>
<div class="tt-now" id="tt-now">
<span class="tt-now-ic" id="tt-now-ic">${ic('volume')}</span>
<span class="tt-now-body">
<span class="tt-now-label">Сейчас озвучивается</span>
<span class="tt-now-title" id="tt-now-title">Тишина в эфире</span>
<span class="tt-now-meta" id="tt-now-meta">Отправьте фразу из лаборатории или дождитесь !tts в чате</span>
</span>
<span class="tt-now-side">
<span class="tt-now-source" id="tt-now-source">НЕТ СИГНАЛА</span>
<span class="tt-now-btns">
<button class="tt-btn tt-btn-ghost tt-btn-sm" type="button" data-tt-act="skip" id="tt-skip">${ic('skip')} Пропустить</button>
<button class="tt-btn tt-btn-ghost tt-btn-sm" type="button" data-tt-act="clear" id="tt-clear">${ic('queue')} Очистить очередь</button>
<button class="tt-btn tt-btn-danger tt-btn-sm" type="button" data-tt-act="stop" id="tt-stop">${ic('stop')} Стоп</button>
</span>
</span>
</div>
</section>
<div class="tt-grid">
<div class="tt-col">
<section class="tt-panel" id="tt-lab">
<div class="tt-panel-head">
<span class="tt-label">Лаборатория озвучки</span>
<span class="tt-note">«Озвучить» — по выбранному адресату (по умолчанию везде). «Шторм» — три фразы подряд.</span>
</div>
<div class="tt-presets">${presets}</div>
<label class="tt-field">
<span class="tt-field-label">Ник зрителя</span>
<input type="text" class="tt-input" id="tt-lab-user" value="Зритель" maxlength="40" placeholder="Ник автора фразы">
</label>
<label class="tt-field">
<span class="tt-field-label">Текст фразы</span>
<textarea class="tt-textarea" id="tt-lab-text" rows="3" maxlength="500" placeholder="Что произнести…">Привет, стрим! Это тест озвучки.</textarea>
</label>
<label class="tt-check" title="Переопределить голос только для этой тестовой фразы (Web Speech)">
<input type="checkbox" id="tt-lab-voice-on"><span>Свой голос для теста</span>
</label>
<div class="tt-lab-voice is-hidden" id="tt-lab-voice">
<div class="tt-slider">
<span class="tt-slider-name">Высота</span>
<input type="range" id="tt-lab-pitch" min="${LIMITS.pitch[0]}" max="${LIMITS.pitch[1]}" step="0.1" value="${pitch}" aria-label="Высота тестового голоса">
<span class="tt-slider-val" id="tt-lab-pitch-val">${pitch.toFixed(1)}×</span>
</div>
<div class="tt-slider">
<span class="tt-slider-name">Скорость</span>
<input type="range" id="tt-lab-rate" min="${LIMITS.rate[0]}" max="${LIMITS.rate[1]}" step="0.1" value="${rate}" aria-label="Скорость тестового голоса">
<span class="tt-slider-val" id="tt-lab-rate-val">${rate.toFixed(1)}×</span>
</div>
</div>
<div class="tt-target">
<span class="tt-slider-name">Куда слать «Озвучить»</span>
<div class="tt-seg" role="group" aria-label="Адресат теста">${targets}</div>
</div>
<div class="tt-lab-actions">
<button class="tt-btn tt-btn-primary tt-grow" type="button" data-tt-act="send">${ic('play')} Озвучить</button>
<button class="tt-btn tt-btn-ghost" type="button" data-tt-act="storm" title="Три фразы подряд — проверка очереди">${ic('queue')} Шторм ×3</button>
</div>
<div class="tt-note" id="tt-lab-note">В превью звук разблокируется первым кликом по странице.</div>
</section>
<section class="tt-panel" id="tt-settings">
<div class="tt-panel-head">
<span class="tt-label">Голос и поведение</span>
<span class="tt-note">Применяется на лету — в превью и в OBS.</span>
</div>
${slider('tt-volume', 'volume', 'Громкость', volume, '%', LIMITS.volume[0], LIMITS.volume[1], 1)}
${slider('tt-maxlen', 'maxLength', 'Макс. символов', maxLength, '', LIMITS.maxLength[0], LIMITS.maxLength[1], 10)}
${slider('tt-pitch', 'pitch', 'Высота голоса', pitch, '×', LIMITS.pitch[0], LIMITS.pitch[1], 0.1)}
${slider('tt-rate', 'rate', 'Скорость речи', rate, '×', LIMITS.rate[0], LIMITS.rate[1], 0.1)}
<div class="tt-stepper">
<span class="tt-slider-name">Фраз в очереди</span>
<div class="tt-stepper-box">
<button class="tt-mini-btn" type="button" data-tt-act="queue-minus" id="tt-queue-minus" aria-label="Уменьшить лимит очереди">${ic('minus')}</button>
<span class="tt-stepper-val" id="tt-queue-val">${queueMax}</span>
<button class="tt-mini-btn" type="button" data-tt-act="queue-plus" id="tt-queue-plus" aria-label="Увеличить лимит очереди">${ic('plus')}</button>
</div>
<span class="tt-unit">шт</span>
</div>
<div class="tt-block">
<span class="tt-label">Движок озвучки</span>
<div class="tt-seg" role="group" aria-label="Движок озвучки">${engineBtns}</div>
<div class="tt-note">В OBS (CEF) нет Web Speech — там автоматически работает аудио-движок StreamElements. «Авто» рекомендуетcя.</div>
</div>
<label class="tt-field">
<span class="tt-field-label">Голос аудио-движка (OBS)</span>
<select class="tt-input tt-select" id="tt-voice" data-tt-key="voice">${voiceOpts}</select>
</label>
<div class="tt-note">Высота и персональные JSON-голоса применяются только к Web Speech. Аудио-движок меняет скорость и громкость.</div>
<label class="tt-toggle">
<span>Карточка на экране<em class="tt-toggle-note">ник + эквалайзер во время речи</em></span>
<input type="checkbox" id="tt-visual" data-tt-key="showVisual" ${showVisual ? 'checked' : ''}>
<div class="tt-track"></div>
</label>
<label class="tt-toggle">
<span>Фильтр ссылок<em class="tt-toggle-note">ссылки заменяются словом «ссылка»</em></span>
<input type="checkbox" id="tt-links" data-tt-key="filterLinks" ${filterLinks ? 'checked' : ''}>
<div class="tt-track"></div>
</label>
<div class="tt-color-row">
<span>Цвет акцента</span>
<span class="tt-hex" id="tt-color-hex">${esc(accent)}</span>
<input type="color" class="tt-color" id="tt-color" data-tt-key="accentColor" value="${esc(accent)}" aria-label="Цвет акцента">
<button class="tt-mini-btn" type="button" data-tt-act="brand" title="Вернуть фирменный розовый">${ic('sync')}</button>
</div>
<div class="tt-accents">${accents}</div>
<label class="tt-field">
<span class="tt-field-label">Персональные голоса (JSON, Web Speech)</span>
<textarea class="tt-textarea tt-mono" id="tt-voices" rows="3" spellcheck="false" placeholder='{"nick":{"pitch":0.5,"rate":1.2}}'>${esc(voicesRaw)}</textarea>
</label>
<div class="tt-note" id="tt-voices-note">Формат: «ник»: { "pitch": 0.1–2, "rate": 0.5–2 }. Применяется при потере фокуса.</div>
<div class="tt-actions">
<button class="tt-btn tt-btn-ghost" type="button" data-tt-act="random">${ic('shuffle')} Случайный голос</button>
<button class="tt-btn tt-btn-danger" type="button" data-tt-act="reset">${ic('trash')} Сбросить виджет</button>
</div>
<div class="tt-cmds">
<div class="tt-cmds-head">${ic('twitch')} <span>Команды чата — клик копирует</span></div>
<div class="tt-chips">${chips}</div>
</div>
</section>
</div>
<div class="tt-col">
<section class="tt-log-panel" id="tt-log-panel">
<header class="tt-log-head">
<div class="tt-log-top">
<span>Живой журнал</span>
<span class="tt-badge" id="tt-log-count">0</span>
</div>
<div class="tt-log-stats">
<div class="tt-stat"><span class="tt-stat-val" id="tt-stat-total">0</span><span class="tt-stat-name">фраз</span></div>
<div class="tt-stat"><span class="tt-stat-val" id="tt-stat-chars">0</span><span class="tt-stat-name">символов</span></div>
<div class="tt-stat"><span class="tt-stat-val" id="tt-stat-avg">—</span><span class="tt-stat-name">средняя длина</span></div>
</div>
</header>
<div class="tt-log-scroll" id="tt-log-scroll">
<div class="tt-log" id="tt-log"></div>
<div class="tt-log-empty" id="tt-log-empty">
${ic('volume')}
<div class="tt-log-empty-title">Журнал пуст</div>
<div class="tt-log-empty-sub">Отправьте фразу из лаборатории или дождитесь !tts в чате — здесь появятся озвученные фразы.</div>
</div>
</div>
<footer class="tt-log-foot">
<span class="tt-log-note">Локально, последние 60 записей.</span>
<div class="tt-log-btns">
<button class="tt-mini-btn" type="button" data-tt-act="log-pause" id="tt-log-pause" title="Приостановить запись">${ic('pause')}</button>
<button class="tt-mini-btn is-danger" type="button" data-tt-act="log-clear" id="tt-log-clear" title="Очистить журнал">${ic('trash')}</button>
</div>
</footer>
</section>
<section class="tt-panel tt-info">
<div class="tt-panel-head"><span class="tt-label">Как это работает</span></div>
<ul class="tt-info-list">
<li><b>Из чата.</b> Любой зритель пишет <code>!tts текст</code> — фраза встаёт в очередь и озвучивается.</li>
<li><b>Два движка.</b> Web Speech — в браузере лаунчера. В OBS (CEF) синтезатора нет, поэтому там работает аудио-движок StreamElements (нужен интернет). «Авто» переключается сам.</li>
<li><b>Защита.</b> Ссылки заменяются словом «ссылка», повторяющиеся буквы схлопываются, длинный текст обрезается, очередь ограничена.</li>
<li><b>Без двойного звука.</b> Живые фразы озвучивает только OBS-экземпляр; превью молчит, пока OBS на связи. Тесты идут по выбранному адресату.</li>
<li><b>Диагностика в OBS.</b> Откройте <code>http://localhost:42069/tts/index.html?debug=1</code> — индикатор внизу покажет движок, WS и автотест через 1.5 с.</li>
</ul>
</section>
</div>
</div>
<div class="tt-toasts" id="tt-toasts"></div>
</div>`;
}