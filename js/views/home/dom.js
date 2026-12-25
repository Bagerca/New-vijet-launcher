// ФАЙЛ: js/views/home/dom.js
/* ФАЙЛ: js/views/home/dom.js — v1
* ТОЧЕЧНЫЕ DOM-АПДЕЙТЕРЫ «ЦЕНТРА УПРАВЛЕНИЯ». Единственный модуль экрана,
* который пишет в документ. Все функции guard'ят отсутствующие узлы.
*
* Вынесено из homeView.js v8.1: логика хвоста журнала, капа DOM-узлов,
* фильтра, счётчиков и аварийной полосы не изменена.
*/
import { LOG_DOM_CAP } from './constants.js';
import { alertModel, alertClass, ic } from './model.js';
import { logEntryHtml, logEmptyHtml } from './template.js';
export function syncAlert(state) {
const el = document.getElementById('hv-alert');
if (!el) return;
const m = alertModel(state);
const cls = alertClass(m);
if (el.className !== cls) el.className = cls;
const txt = el.querySelector('.hv-alert-text');
if (txt && txt.textContent !== m.text) txt.textContent = m.text;
}
export function setTilesHtml(html) {
const tiles = document.getElementById('hv-tiles');
if (tiles) tiles.innerHTML = html;
}
export function setCardHtml(id, html) {
const card = document.getElementById(id);
if (card) card.innerHTML = html;
}
/** Фильтр журнала: подсветка пилюль + видимость строк + прокрутка вниз. */
export function applyFilter(filter) {
const nav = document.getElementById('hv-filter');
if (nav) {
nav.querySelectorAll('.hv-pill').forEach(p => {
p.classList.toggle('is-active', p.getAttribute('data-hv-filter') === filter);
});
}
const term = document.getElementById('hv-terminal');
if (term) {
term.querySelectorAll('.hv-log').forEach(el => {
el.classList.toggle('is-hidden', filter !== 'all' && el.getAttribute('data-type') !== filter);
});
term.scrollTop = term.scrollHeight;
}
}
export function scrollTerminal() {
const term = document.getElementById('hv-terminal');
if (term) term.scrollTop = term.scrollHeight;
}
export function resetTerminal(text) {
const term = document.getElementById('hv-terminal');
if (term) term.innerHTML = logEmptyHtml(text);
}
/**
* Хвост журнала: дописываем только новые записи, лишние снимаем с начала.
* @returns {boolean} был ли терминал в DOM
*/
export function appendLogs(fresh, filter) {
const term = document.getElementById('hv-terminal');
if (!term) return false;
const empty = document.getElementById('hv-log-empty');
if (empty) empty.remove();
fresh.forEach(log => term.insertAdjacentHTML('beforeend', logEntryHtml(log, filter)));
while (term.querySelectorAll('.hv-log').length > LOG_DOM_CAP) {
const first = term.querySelector('.hv-log');
if (first) first.remove(); else break;
}
term.scrollTop = term.scrollHeight;
return true;
}
export function syncFilterCounts(counts) {
const nav = document.getElementById('hv-filter');
if (!nav) return;
nav.querySelectorAll('.hv-pill').forEach(p => {
const em = p.querySelector('em');
const id = p.getAttribute('data-hv-filter');
if (em && counts[id] !== undefined) em.textContent = counts[id];
});
}
/** Кнопка очистки журнала: arm-подтверждение вторым нажатием. */
export function setClearArmed(armed) {
const btn = document.getElementById('hv-clear');
if (!btn) return;
btn.classList.toggle('is-armed', Boolean(armed));
btn.innerHTML = armed ? ic('check') : ic('trash');
btn.title = armed ? 'Подтвердите очистку' : 'Очистить журнал';
}