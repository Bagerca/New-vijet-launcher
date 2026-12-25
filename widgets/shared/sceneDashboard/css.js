// ФАЙЛ: widgets/shared/sceneDashboard/css.js
/* ФАЙЛ: widgets/shared/sceneDashboard/css.js — v1
* ЗАГРУЗКА СТИЛЕЙ ФАБРИКИ. Параллельные <link>, идемпотентно,
* никогда не реджектится.
*
* cssPromise — ЕДИНСТВЕННОЕ модульное состояние этого файла и оно
* сознательно общее на всё приложение: стили экранов сцен грузятся
* один раз, а не по разу на каждый kind. В замыкание фабрики его
* уносить нельзя — иначе «Начало» и «Конец» качали бы CSS дважды.
*/
import { CSS_FILES, CSS_TIMEOUT } from './constants.js';

let cssPromise = null;

function loadOneCss({ id, href }) {
return new Promise((resolve) => {
const existing = document.getElementById(id);
if (existing) {
if (existing.dataset.loaded === '1') { resolve(true); return; }
existing.addEventListener('load', () => resolve(true), { once: true });
existing.addEventListener('error', () => resolve(false), { once: true });
return;
}
const link = document.createElement('link');
link.id = id;
link.rel = 'stylesheet';
link.href = href;
link.dataset.loaded = '0';
link.onload = () => { link.dataset.loaded = '1'; resolve(true); };
link.onerror = () => { console.error('[SceneDash:css] не загрузился:', href); link.remove(); resolve(false); };
document.head.appendChild(link);
});
}

export function preload() {
if (cssPromise) return cssPromise;
const t0 = performance.now();
const all = Promise.all(CSS_FILES.map(loadOneCss)).then((r) => {
const ok = r.every(Boolean);
if (ok) console.log(`[SceneDash:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
else console.warn('[SceneDash:css] часть стилей недоступна');
return ok;
});
let timer = null;
const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[SceneDash:css] таймаут'); resolve(false); }, CSS_TIMEOUT); });
cssPromise = Promise.race([all, guard]).then((ok) => {
if (timer) { clearTimeout(timer); timer = null; }
if (!ok) cssPromise = null;
return ok;
});
return cssPromise;
}