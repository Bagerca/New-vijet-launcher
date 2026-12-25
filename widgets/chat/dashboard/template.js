// ФАЙЛ: widgets/chat/dashboard/template.js
/* ФАЙЛ: widgets/chat/dashboard/template.js — v8
*
* НОВОЕ В v8: панель «Предпоказ ссылок» — мастер-тумблер, вид карточки,
* лимит на сообщение и описание. Всё собирается из существующих классов
* дашборда и стандартных data-cd-key/data-cd-type, поэтому контроллер
* подхватывает их без новых обработчиков.
*
* СОХРАНЕНО ИЗ v7: кастомные баблы без превью-карточек, режим ширины,
* палитра, поведение/фильтры, лаборатория сообщений.
*/
import {
normalizeChatConfig, CHAT_LIMITS, CHAT_FONTS, CHAT_ANIMATIONS, CHAT_REPLY_STYLES,
CHAT_BADGE_STYLES, CHAT_AVATAR_SHAPES, CHAT_ALLOW_MODES, CHAT_DIRECTIONS,
CHAT_WIDTH_MODES, CHAT_LINK_STYLES
} from '../config.js';
import { headerHtml, stageHtml } from '../../shared/dashboardKit/index.js';
import { ic, esc, unitFor, PRESETS, EMOTE_CHIPS, HEADER_CFG, STAGE_CFG } from './constants.js';

function slider(key, label, value) {
const [min, max] = CHAT_LIMITS[key];
const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
return `
<div class="cd-slider">
<span class="cd-slider-name">${esc(label)}</span>
<input type="range" data-cd-key="${key}" data-cd-type="number" min="${min}" max="${max}" step="1" value="${value}" style="--range-fill:${fill.toFixed(2)}%;" aria-label="${esc(label)}">
<span class="cd-slider-val" data-cd-val="${key}">${value}${unitFor(key)}</span>
</div>`;
}

function toggle(key, label, on) {
return `
<label class="cd-toggle">
<span>${esc(label)}</span>
<input type="checkbox" data-cd-key="${key}" data-cd-type="bool" ${on ? 'checked' : ''}>
<div class="cd-track"></div>
</label>`;
}

function seg(key, options, current, label) {
return `
<div class="cd-seg" role="group" aria-label="${esc(label)}">
${options.map(o => `<button class="cd-seg-btn ${o.id === current ? 'is-active' : ''}" type="button" data-cd-set="${key}" data-cd-value="${o.id}" aria-pressed="${o.id === current}">${esc(o.label)}</button>`).join('')}
</div>`;
}

function selectRow(key, label, options, current) {
return `
<label class="cd-field-inline">
<span>${esc(label)}</span>
<select class="cd-select" data-cd-key="${key}" data-cd-type="string">
${options.map(o => `<option value="${o.id}" ${o.id === current ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
</select>
</label>`;
}

export function renderTemplate(state) {
const c = normalizeChatConfig(state.config.widgets.chat);
const presets = PRESETS.map(p => `<button class="cd-preset" type="button" data-cd-act="preset" data-arg="${p.id}">${esc(p.label)}</button>`).join('');
const emotes = EMOTE_CHIPS.map(e => `<button class="cd-emote-chip" type="button" data-cd-act="emote" data-arg="${e}">${e}</button>`).join('');

return `
<div class="cd-main" id="cd-main">
<section class="cd-card card">
${headerHtml(HEADER_CFG, state)}
${stageHtml(STAGE_CFG)}
</section>

<div class="cd-grid">
<div class="cd-col">

<section class="cd-panel">
<div class="cd-panel-head">
<span class="cd-label">Кастомные баблы</span>
<label class="cd-toggle cd-toggle-inline" title="Мастер-тумблер: выключите — все персональные баблы погаснут разом">
<span>КАСТОМ ВКЛ.</span>
<input type="checkbox" data-cd-key="customBubbles" data-cd-type="bool" ${c.customBubbles ? 'checked' : ''}>
<div class="cd-track"></div>
</label>
</div>
<div class="cd-note">Баблы из системного реестра включены по умолчанию у своих ников. Отключить можно всех сразу тумблером выше или конкретного зрителя — в списке ниже.</div>
<div class="cd-cb-picker">
<label class="cd-cb-field">
<span class="cd-cb-field-label">Вид бабла</span>
<select class="cd-select" id="cd-cb-kind" aria-label="Вид кастомного бабла"></select>
</label>
<button class="cd-btn cd-btn-primary cd-cb-view" type="button" data-cd-act="cb-inspect" id="cd-cb-view" title="Открыть бабл крупно на верхнем превью">${ic('search')} Посмотреть</button>
</div>
<div class="cd-note" id="cd-cb-hint"></div>
<div class="cd-block">
<div class="cd-block-head">
<span class="cd-label">Кому назначен</span>
<span class="cd-note" id="cd-cb-count">0 / 0</span>
</div>
<div class="cd-cb-list" id="cd-cb-list"></div>
<div class="cd-us-empty" id="cd-cb-empty-list">Пока никому не назначен бабл.</div>
<div class="cd-cb-add">
<input type="text" class="cd-input" id="cd-cb-nick" placeholder="Ник зрителя" maxlength="28" aria-label="Ник зрителя">
<button class="cd-btn cd-btn-ghost" type="button" data-cd-act="cb-assign">${ic('plus')} Назначить</button>
</div>
</div>
<div class="cd-note">Команды модераторов: <code>!chatcustom off</code> — все баблы, <code>!chatcustom ник off</code> — точечно, <code>!chatcustom ник reset</code> — вернуть системный.</div>
</section>

<section class="cd-panel">
<div class="cd-panel-head">
<span class="cd-label">Предпоказ ссылок</span>
<label class="cd-toggle cd-toggle-inline" title="Мастер-тумблер: выключите — ссылки останутся обычным текстом">
<span>КАРТОЧКИ ВКЛ.</span>
<input type="checkbox" data-cd-key="showLinkPreviews" data-cd-type="bool" ${c.showLinkPreviews ? 'checked' : ''}>
<div class="cd-track"></div>
</label>
</div>
<div class="cd-note">Ссылка из чата превращается в карточку: обложка, заголовок, описание и автор — как в мессенджерах. YouTube отдаёт ещё и длительность ролика. Метаданные собирает сервер лаунчера один раз на все оверлеи.</div>
${selectRow('linkPreviewStyle', 'Вид превью', CHAT_LINK_STYLES, c.linkPreviewStyle)}
${slider('linkPreviewMax', 'Карточек в сообщении', c.linkPreviewMax)}
${toggle('linkPreviewDesc', 'Показывать описание', c.linkPreviewDesc)}
<div class="cd-note">«Карточка» — обложка и два ряда текста, «Строка» — компактно в одну линию для игровой сцены. Если сайт не отдал метаданные, карточка покажет площадку и адрес: ссылка не потеряется.</div>
</section>

<section class="cd-panel">
<div class="cd-block">
<span class="cd-label">Режим ширины</span>
${seg('widthMode', CHAT_WIDTH_MODES, c.widthMode, 'Режим ширины бабла')}
<div class="cd-note">«По тексту» — короткий бабл для короткого сообщения. «Фиксированная» — все баблы одной ширины. Фото, карточки ссылок и скин «Минимал» всегда на полную ширину.</div>
</div>
<div class="cd-row2">
${selectRow('avatarShape', 'Форма аватара', CHAT_AVATAR_SHAPES, c.avatarShape)}
${selectRow('font', 'Шрифт', CHAT_FONTS, c.font)}
</div>
<div class="cd-row2">
${toggle('showAvatars', 'Аватарки', c.showAvatars)}
${toggle('uppercaseNick', 'Ник капсом', c.uppercaseNick)}
</div>
<div class="cd-block">
<span class="cd-label">Палитра бабла</span>
<div class="cd-color-row" data-cd-bg-row>
<span>Цвет фона</span>
<span class="cd-hex" id="cd-bg-hex">${esc(c.bgColor)}</span>
<input type="color" class="cd-color" data-cd-key="bgColor" data-cd-type="string" value="${esc(c.bgColor)}" aria-label="Цвет фона">
</div>
${slider('bgOpacity', 'Плотность фона', c.bgOpacity)}
<div class="cd-color-row" data-cd-bg-row>
<span>Цвет текста</span>
<span class="cd-hex" id="cd-text-hex">${esc(c.textColor)}</span>
<input type="color" class="cd-color" data-cd-key="textColor" data-cd-type="string" value="${esc(c.textColor)}" aria-label="Цвет текста">
</div>
<div class="cd-note" id="cd-palette-note"></div>
</div>
<div class="cd-actions">
<button class="cd-btn cd-btn-ghost" type="button" data-cd-act="random">${ic('shuffle')} Случайный стиль</button>
<button class="cd-btn cd-btn-ghost" type="button" data-cd-act="export">${ic('copy')} Скопировать JSON</button>
</div>
<div class="cd-note">Мастер-тумблер, сброс и команды чата — в шапке сверху.</div>
</section>

<section class="cd-panel">
<div class="cd-panel-head">
<span class="cd-label">Поведение и фильтры</span>
<span class="cd-note">Применяется на лету — в превью и в OBS.</span>
</div>
${slider('messageLife', 'Время жизни (0 — всегда)', c.messageLife)}
${slider('maxMessages', 'Сообщений в кадре', c.maxMessages)}
<div class="cd-block"><span class="cd-label">Анимация появления</span>${seg('animation', CHAT_ANIMATIONS, c.animation, 'Анимация')}</div>
<div class="cd-block"><span class="cd-label">Направление ленты</span>${seg('direction', CHAT_DIRECTIONS, c.direction, 'Направление')}</div>
<div class="cd-block"><span class="cd-label">Оформление ответа</span>${seg('replyStyle', CHAT_REPLY_STYLES, c.replyStyle, 'Ответ')}</div>
<div class="cd-block"><span class="cd-label">Бейджи</span>${seg('badgeStyle', CHAT_BADGE_STYLES, c.badgeStyle, 'Бейджи')}</div>
<div class="cd-row2">
${toggle('showBadges', 'Бейджи', c.showBadges)}
${toggle('showTimestamps', 'Время', c.showTimestamps)}
</div>
<div class="cd-row2">
${toggle('showReplies', 'Ответы', c.showReplies)}
${toggle('fadeMask', 'Растворение сверху', c.fadeMask)}
</div>
${toggle('hideCommands', 'Прятать команды (!play, !sr…)', c.hideCommands)}
${selectRow('allowMode', 'Кто попадает в чат', CHAT_ALLOW_MODES, c.allowMode)}
<label class="cd-field">
<span class="cd-field-label">Игнор-лист ников (через запятую)</span>
<textarea class="cd-textarea" data-cd-key="blockedUsers" data-cd-type="string" rows="2" placeholder="moobot, nightbot">${esc(c.blockedUsers)}</textarea>
</label>
<label class="cd-field">
<span class="cd-field-label">Бан-слова (через запятую)</span>
<textarea class="cd-textarea" data-cd-key="blockedWords" data-cd-type="string" rows="2" placeholder="спам, реклама">${esc(c.blockedWords)}</textarea>
</label>
<div class="cd-note">Команды модераторов переехали в кнопку «Команды» в шапке — клик по строке копирует.</div>
</section>
</div>

<div class="cd-col cd-col-side">
<section class="cd-panel cd-composer">
<div class="cd-panel-head">
<span class="cd-label">Лаборатория сообщений</span>
<span class="cd-note">Уходит в настоящий виджет — и в превью, и в OBS.</span>
</div>
<div class="cd-presets">${presets}</div>
<div class="cd-row2">
<input type="text" class="cd-input" id="cd-c-nick" value="zloy_kot" maxlength="28" placeholder="Ник" aria-label="Ник автора">
<div class="cd-color-mini">
<input type="color" class="cd-color" id="cd-c-color" value="#00e5ff" aria-label="Цвет ника">
<button class="cd-mini-btn" type="button" data-cd-act="randcolor" title="Случайный цвет">${ic('shuffle')}</button>
</div>
</div>
<textarea class="cd-textarea" id="cd-c-text" rows="3" placeholder="Текст сообщения. Смайлы: Kappa, LUL… Фото: ссылка img.hishi.icu / .png / .jpg. Карточка: любая ссылка на YouTube или сайт" aria-label="Текст сообщения">привет, го катку Kappa</textarea>
<div class="cd-emote-chips">${emotes}</div>
<div class="cd-checks">
<label class="cd-check"><input type="checkbox" id="cd-c-mod"><span>MOD</span></label>
<label class="cd-check"><input type="checkbox" id="cd-c-sub"><span>SUB</span></label>
<label class="cd-check"><input type="checkbox" id="cd-c-vip"><span>VIP</span></label>
<label class="cd-check"><input type="checkbox" id="cd-c-first"><span>Первое</span></label>
<label class="cd-check"><input type="checkbox" id="cd-c-highlight"><span>Хайлайт</span></label>
<label class="cd-check"><input type="checkbox" id="cd-c-reply"><span>Ответ</span></label>
</div>
<div class="cd-reply-fields is-hidden" id="cd-reply-fields">
<input type="text" class="cd-input" id="cd-c-reply-user" value="ksusha__sher" maxlength="28" placeholder="Кому отвечаем" aria-label="Автор исходного">
<input type="text" class="cd-input" id="cd-c-reply-text" value="го катку сегодня?" maxlength="120" placeholder="Текст исходного" aria-label="Текст исходного">
</div>
<div class="cd-composer-actions">
<button class="cd-btn cd-btn-primary cd-grow" type="button" data-cd-act="send">${ic('play')} Отправить</button>
<button class="cd-btn cd-btn-ghost" type="button" data-cd-act="burst" title="Восемь сообщений подряд">${ic('queue')} Шторм ×8</button>
</div>
<div class="cd-row2">
<button class="cd-btn cd-btn-ghost" type="button" data-cd-act="pause" id="cd-c-pause">${ic('pause')} Пауза потока</button>
<button class="cd-btn cd-btn-danger" type="button" data-cd-act="clear">${ic('trash')} Очистить чат</button>
</div>
<div class="cd-note">Ctrl + Enter в поле текста — быстрая отправка. Пресеты «Фото» проверяют картинки, «Ссылка YT» / «Ссылка сайт» — карточки предпоказа.</div>
</section>
</div>
</div>

<div class="cd-toasts" id="cd-toasts"></div>
</div>`;
}