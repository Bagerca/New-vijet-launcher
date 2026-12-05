/* ФАЙЛ: widgets/uptime/dashboard/template.js — v3 (подпись приведена к мягким углам бегущей строки) */
import { ic, esc, COMMANDS, BRAND_ACCENT, normalizeHex, isTrue, uptimeOf } from './constants.js';
export function renderTemplate(state) {
const c = uptimeOf(state);
const active = c.isActive === undefined ? true : isTrue(c.isActive);
const test = isTrue(c.testMode);
const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
const chips = COMMANDS.map(item => `
<button class="ut-chip" type="button" data-copy="${esc(item.copy)}" title="${esc(item.title)}">
<span class="ut-chip-ic">${ic('copy')}</span><code>${esc(item.cmd)}</code>
</button>`).join('');
return `
<div class="ut-main" id="ut-main">
<section class="ut-card card">
<header class="ut-head">
<div class="ut-head-left">
<h3 class="ut-title">${ic('obs')} Таймер трансляции</h3>
<span class="ut-badge" id="ut-badge-server">СЕРВЕР</span>
<span class="ut-badge" id="ut-badge-state">НА ЭКРАНЕ</span>
<span class="ut-badge" id="ut-badge-live">ЭФИР</span>
<span class="ut-badge" id="ut-badge-source">СИГНАЛ</span>
</div>
<div class="ut-head-right">
<label class="ut-toggle ut-toggle-head" title="Мастер-выключатель: показывать таймер на стриме">
<span>ТАЙМЕР ВКЛ.</span>
<input type="checkbox" id="ut-master" data-ut-key="isActive" ${active ? 'checked' : ''}>
<div class="ut-track"></div>
</label>
<button class="ut-icon-btn" id="ut-refresh" type="button" title="Перезапустить превью виджета" aria-label="Перезапустить превью">${ic('sync')}</button>
</div>
</header>
<div class="ut-stage" id="ut-stage" style="--stage-accent:${esc(accent)};">
<div class="ut-stage-frame" id="ut-stage-frame"></div>
<div class="ut-stage-loading" id="ut-stage-loading"><div class="ut-spinner"></div><span>Загружаю виджет…</span></div>
<div class="ut-stage-off is-hidden" id="ut-stage-off">
<div class="ut-stage-off-icon">${ic('noSignal')}</div>
<div class="ut-stage-off-title">Таймер скрыт</div>
<div class="ut-stage-off-sub">Виджет работает и следит за эфиром, но не показывается на стриме.</div>
<button class="ut-btn ut-btn-primary" id="ut-off-show" type="button">${ic('power')} Показать на экране</button>
</div>
</div>
<div class="ut-now" id="ut-now" style="--now-accent:${esc(accent)};">
<span class="ut-now-dot" id="ut-now-dot"></span>
<div class="ut-now-body">
<span class="ut-now-label">Сейчас на экране</span>
<span class="ut-now-title" id="ut-now-title">Ожидание виджета</span>
</div>
<div class="ut-now-side">
<span class="ut-now-time" id="ut-now-time">--:--</span>
<span class="ut-now-source" id="ut-now-source">НЕТ СИГНАЛА</span>
</div>
</div>
</section>
<div class="ut-grid">
<section class="ut-panel">
<div class="ut-panel-head">
<span class="ut-label">Оформление и режим</span>
<span class="ut-note">Применяется на лету — в превью и в OBS.</span>
</div>
<div class="ut-color-row">
<span>Цвет акцента</span>
<span class="ut-hex" id="ut-color-hex">${esc(accent)}</span>
<input type="color" class="ut-color" id="ut-color" data-ut-key="accentColor" value="${esc(accent)}" aria-label="Цвет акцента">
<button class="ut-mini-btn" id="ut-color-brand" type="button" title="Вернуть фирменный цвет">${ic('sync')}</button>
</div>
<label class="ut-toggle">
<span>Тест-режим «В ЭФИРЕ»<em class="ut-toggle-note">таймер идёт с 01:23:45 без реального эфира</em></span>
<input type="checkbox" id="ut-test" data-ut-key="testMode" ${test ? 'checked' : ''}>
<div class="ut-track"></div>
</label>
<div class="ut-note">Статус эфира виджет берёт с Twitch каждые 30 секунд. Если канал не задан в «Настройках», виджет не показывается. Капсула собрана в едином стиле со шкалой цели и бегущей строкой: мягкие скруглённые углы, цветной трек, белый бейдж статуса слева и время в белой плашке справа. В эфире трек залит акцентом с бегущими полосками, оффлайн — приглушённый серый.</div>
<div class="ut-actions">
<button class="ut-btn ut-btn-danger" id="ut-reset" type="button">${ic('trash')} Сбросить виджет к настройкам по умолчанию</button>
</div>
<div class="ut-cmds">
<div class="ut-cmds-head">${ic('twitch')} <span>Команды чата для модераторов — клик копирует</span></div>
<div class="ut-chips">${chips}</div>
</div>
</section>
<section class="ut-panel">
<div class="ut-panel-head">
<span class="ut-label">Телеметрия виджета</span>
<span class="ut-note">Живой сигнал: OBS важнее превью.</span>
</div>
<div class="ut-tel">
<div class="ut-tel-row"><span class="ut-tel-name">Статус</span><span class="ut-tel-val" id="ut-tel-status">—</span></div>
<div class="ut-tel-row"><span class="ut-tel-name">Время в эфире</span><span class="ut-tel-val is-time" id="ut-tel-time">—</span></div>
<div class="ut-tel-row"><span class="ut-tel-name">Источник</span><span class="ut-tel-val" id="ut-tel-source">—</span></div>
<div class="ut-tel-row"><span class="ut-tel-name">Канал</span><span class="ut-tel-val" id="ut-tel-channel">—</span></div>
<div class="ut-tel-row"><span class="ut-tel-name">Обновление</span><span class="ut-tel-val" id="ut-tel-updated">—</span></div>
</div>
<ul class="ut-info-list">
<li><b>Автоопрос.</b> Раз в 30 секунд виджет спрашивает Twitch, идёт ли эфир, и считает время от начала трансляции.</li>
<li><b>Тест-режим.</b> Показывает «В ЭФИРЕ» и таймер без стрима — удобно проверить оформление до эфира.</li>
<li><b>Сигнал.</b> Бейдж показывает, откуда данные: из OBS или из превью лаунчера. Heartbeat каждые 5 секунд.</li>
</ul>
</section>
</div>
<div class="ut-toasts" id="ut-toasts"></div>
</div>`;
}