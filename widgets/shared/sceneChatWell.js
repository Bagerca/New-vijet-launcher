// ФАЙЛ: widgets/shared/sceneChatWell.js
/* ФАЙЛ: widgets/shared/sceneChatWell.js — v2
* ЕДИНЫЙ КОЛОДЕЦ ЧАТА: разметка и поведение для «Начала», «Конца» и «Общения».
*
* Контракт не изменился:
*   createChatWell(el, { title, visible }) → { update({title, visible}), destroy(), el }
*
*   • разметка строится один раз при создании;
*   • update() пишет только то, что изменилось (textContent / класс),
*     поэтому его безопасно звать на каждом кадре конфига;
*   • заголовок всегда идёт через textContent — HTML из конфига не исполняется;
*   • тело колодца пустое СОЗНАТЕЛЬНО: заглушки «Здесь появится чат трансляции»
*     нет ни на одной сцене, поверх рисует настоящий виджет чата.
*
* НОВОЕ В v2 — разметка центрированного заголовка:
*   линейка · [точка + заголовок] · линейка, под ними градиентный разделитель.
*   Точка и заголовок обёрнуты в .sc-well-plate, чтобы центрироваться как одна
*   группа, а не как два независимых flex-элемента.
*
* Модуль без зависимостей: его импортирует и виджет с WidgetCore (start/end),
* и лёгкая страница фона (bg). Типографика, цвета и геометрия приходят из CSS
* (sceneChatWell.css владеет шрифтом сам — см. его шапку).
*/

const LOG = '[ChatWell]';
/** Дефолт заголовка — совпадает с default chatTitle в манифесте. */
export const CHAT_WELL_TITLE = 'Чат трансляции';
/** Совпадает с TEXT_MAX.chatTitle в shared/sceneScreens.js. */
const TITLE_MAX = 32;

function cleanTitle(raw, fallback) {
const s = String(raw ?? '')
.replace(/<[^>]*>/g, '')
.replace(/\s+/g, ' ')
.trim();
return (s || fallback).slice(0, TITLE_MAX);
}

/**
* @param {HTMLElement|null} el — пустой контейнер колодца в разметке сцены
* @param {{title?:string, visible?:boolean}} options
* @returns {{update:Function, destroy:Function, el:HTMLElement|null}}
*/
export function createChatWell(el, options = {}) {
if (!el) {
console.warn(`${LOG} контейнер колодца не найден — компонент работает вхолостую`);
return { update() {}, destroy() {}, el: null };
}

el.classList.add('sc-well');
// Колодец — подложка под другой источник OBS, для скринридера он декоративный.
el.setAttribute('aria-hidden', 'true');
el.innerHTML =
'<div class="sc-well-head">' +
'<span class="sc-well-rule sc-well-rule-l"></span>' +
'<span class="sc-well-plate">' +
'<span class="sc-well-dot"></span>' +
'<span class="sc-well-title"></span>' +
'</span>' +
'<span class="sc-well-rule sc-well-rule-r"></span>' +
'</div>' +
'<i class="sc-well-line"></i>';

const titleEl = el.querySelector('.sc-well-title');
const state = { title: '', visible: null };

function update(next = {}) {
if (next.title !== undefined) {
const text = cleanTitle(next.title, CHAT_WELL_TITLE);
if (text !== state.title) {
state.title = text;
titleEl.textContent = text;
}
}
if (next.visible !== undefined) {
const on = next.visible === true || String(next.visible) === 'true';
if (on !== state.visible) {
state.visible = on;
el.classList.toggle('is-hidden', !on);
}
}
}

function destroy() {
el.innerHTML = '';
el.classList.remove('sc-well', 'is-hidden');
state.title = '';
state.visible = null;
}

update({
title: options.title === undefined ? CHAT_WELL_TITLE : options.title,
visible: options.visible === undefined ? true : options.visible
});

return { update, destroy, el };
}