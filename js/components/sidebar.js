// ФАЙЛ: js/components/sidebar.js
/* ФАЙЛ: js/components/sidebar.js — v5 (кнопка сезонной темы возвращена + раздел «Производительность»)
* Кибер-лиса, группы навигации, живой статус OBS/сервера/канала.
*
* ФИКС v5: в v4 (фаза 0 оптимизации) файл был перезаписан от базовой версии
* без кнопки темы — она пропала из футера. Кнопка «Новогодняя тема» возвращена
* на своё место, раздел «Производительность» сохранён.
*
* Разметка кнопки — здесь; логика переключения и скин — в js/theme/themeManager.js
* (импорт бутит менеджер; клик делегирован на документ, переживает перерисовки футера).
* Стили кнопки — в css/themes/newyear.css (файл фичи, sidebar.css не тронут).
* Активное состояние входит в сигнатуру футера, поэтому кнопка перерисовывается
* ровно в момент переключения темы — и в этом окне, и после ресинка конфига.
*/
import { icons } from '../utils/icons.js';
import { store } from '../store.js';
import { themeManager } from '../theme/themeManager.js';

/**
* Единый источник навигации. Новый раздел = новая строка здесь,
* роут регистрируется в js/app.js. Бейдж 'update' — слот под NEW у Дашборда.
*/
const NAV_GROUPS = [
{
id: 'overview',
label: 'Обзор',
items: [
{ href: '#/home', label: 'Дашборд', icon: 'home', badge: 'update' }
]
},
{
id: 'stream',
label: 'Стрим',
items: [
{ href: '#/widgets-v2', label: 'Оверлеи', icon: 'layers' },
{ href: '#/remote', label: 'Управление', icon: 'remote' }
]
},
{
id: 'system',
label: 'Система',
items: [
{ href: '#/perf', label: 'Производительность', icon: 'flask' },
{ href: '#/settings', label: 'Настройки', icon: 'settings' },
{ href: '#/guide', label: 'Инструкция', icon: 'guide' }
]
}
];

function esc(s) {
return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function ic(name) {
return typeof icons[name] === 'function' ? icons[name]() : '';
}

function cleanVer(v) {
return String(v || '').replace(/^(?:pack-)?v+/i, '') || '1.0.0';
}

/** Снимок данных для футера/бренда — только то, что реально показываем. */
function statusModel(state) {
const s = state || {};
return {
obsOn: s.obsStatus === 'connected',
srvOn: Boolean(s.serverOnline),
channel: String(s.config?.twitchChannel || '').trim() || 'Не указан',
version: cleanVer(s.updateInfo?.currentVersion),
hasUpdate: Boolean(s.updateInfo?.hasUpdate),
nyTheme: themeManager.isActive(s)
};
}

function footerSig(m) {
return JSON.stringify([m.obsOn, m.srvOn, m.channel, m.nyTheme]);
}

function footerHtml(m) {
return `
<div class="sb-status-row" title="OBS Studio — WebSocket 4455">
<span class="sb-status-name">${ic('obs')}<i>OBS</i></span>
<span class="sb-status-val ${m.obsOn ? 'is-on' : 'is-off'}"><span class="sb-dot"></span><span class="sb-status-text">${m.obsOn ? 'Подключен' : 'Оффлайн'}</span></span>
</div>
<div class="sb-status-row" title="Локальный сервер лаунчера — порт 42069">
<span class="sb-status-name">${ic('sync')}<i>Сервер</i></span>
<span class="sb-status-val ${m.srvOn ? 'is-on' : 'is-off'}"><span class="sb-dot"></span><span class="sb-status-text">${m.srvOn ? 'Онлайн' : 'Оффлайн'}</span></span>
</div>
<div class="sb-channel" title="Канал Twitch: ${esc(m.channel)}">${ic('twitch')}<span class="sb-channel-name">${esc(m.channel)}</span></div>
<button type="button" class="sb-theme-btn ${m.nyTheme ? 'is-on' : ''}" data-sb-theme aria-pressed="${m.nyTheme}" title="${m.nyTheme ? 'Вернуть обычные цвета и убрать декорации' : 'Применить новогоднюю тему: праздничные цвета, гирлянда и мишура на рамке вебки'}">
<span class="sb-theme-ic" aria-hidden="true">🎄</span>
<span class="sb-theme-label">${m.nyTheme ? 'Вернуть обычную тему' : 'Новогодняя тема'}</span>
</button>`;
}

function updateBadgeHtml(m) {
return m.hasUpdate ? '<span class="sb-new">NEW</span>' : '';
}

/**
* Разметка сайдбара. Вызывается из renderAppLayout при каждой смене экрана.
* Живые обновления между рендерами делает syncSidebar() по подписке Store.
*/
export function Sidebar(currentPath) {
const m = statusModel(store.getState());
const groupsHtml = NAV_GROUPS.map(group => {
const links = group.items.map(item => {
const active = currentPath === item.href;
const badgeSlot = item.badge === 'update'
? `<span class="sb-new-slot" data-sb-update>${updateBadgeHtml(m)}</span>`
: '';
return `
<a href="${item.href}" class="sb-link ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''} title="${esc(item.label)}">
<span class="sb-ic">${ic(item.icon)}</span>
<span class="sb-label">${esc(item.label)}</span>
${badgeSlot}
</a>`;
}).join('');
return `
<div class="sb-group" data-group="${group.id}">
<span class="sb-group-label">${esc(group.label)}</span>
${links}
</div>`;
}).join('');
return `
<aside class="sidebar">
<a href="#/home" class="sb-brand" title="Stream Pack — на дашборд">
<span class="sb-logo">${icons.foxLogo(38)}</span>
<span class="sb-brand-text">
<span class="sb-title">Stream<em>Pack</em></span>
<span class="sb-version" data-sb-version>v${esc(m.version)}</span>
</span>
</a>
<nav class="sb-nav" aria-label="Разделы приложения">
${groupsHtml}
</nav>
<footer class="sb-footer" data-sb-footer data-sig="${esc(footerSig(m))}">
${footerHtml(m)}
</footer>
</aside>`;
}

/**
* Точечная синхронизация живых данных сайдбера без перерисовки layout.
* Подписывается на Store один раз в js/app.js. Guard на отсутствующие узлы:
* на error-экране сайдбара может не быть — это не ошибка.
*/
export function syncSidebar(state) {
try {
const m = statusModel(state);
const footer = document.querySelector('[data-sb-footer]');
if (footer) {
const sig = footerSig(m);
if (footer.dataset.sig !== sig) {
footer.dataset.sig = sig;
footer.innerHTML = footerHtml(m);
}
}
const ver = document.querySelector('[data-sb-version]');
if (ver) {
const text = `v${m.version}`;
if (ver.textContent !== text) ver.textContent = text;
}
const slot = document.querySelector('[data-sb-update]');
if (slot) {
const html = updateBadgeHtml(m);
if (slot.innerHTML !== html) slot.innerHTML = html;
}
} catch (e) {
console.warn('[Sidebar] Синхронизация статуса не удалась:', e);
}
}