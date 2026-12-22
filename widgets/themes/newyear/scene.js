// ФАЙЛ: widgets/themes/newyear/scene.js
/* ФАЙЛ: widgets/themes/newyear/scene.js — v1
* ФОН НОВОГОДНИХ СЦЕН: «Начало», «Конец», «Общение».
*
* Зачем отдельный модуль: в style.css этих виджетов зашиты светлые
* розово-мятные швы (--bg-seam-*), розовый ореол заголовка и розовые
* pulse-анимации. Одной перекраски accentPink/accentGreen недостаточно —
* фон остаётся пастельно-розовым. Модуль подставляет собственные токены
* темы и включает класс html.ny-scene, а scene.css рисует по ним
* праздничный меш «красный + хвойный с золотым швом».
*
* ВСЁ ЖИВЁТ ЗДЕСЬ. В widgets/startscreen, widgets/endscreen и widgets/bg
* нет ни строчки про Новый год. Выключение темы снимает класс и переменные —
* документ мгновенно возвращается к собственным значениям виджета.
*/
import { NEWYEAR_ID, NEWYEAR_SCENE } from '../../../data/themes/newyear.js';

const CSS_ID = 'ny-scene-css';
const CLASS_NAME = 'ny-scene';
const LOG = '[NewYear:scene]';

/** CSS-переменная документа → ключ в NEWYEAR_SCENE. Единственная карта маппинга. */
const VARS = {
'--ny-bg-red': 'red',
'--ny-bg-red-soft': 'redSoft',
'--ny-bg-green': 'green',
'--ny-bg-green-soft': 'greenSoft',
'--ny-bg-gold': 'gold',
'--ny-bg-gold-soft': 'goldSoft',
'--ny-bg-a': 'seamA',
'--ny-bg-b': 'seamB',
'--ny-bg-c': 'seamC',
'--ny-bg-d': 'seamD',
'--ny-vignette': 'vignette',
'--ny-glow-red': 'glowRed',
'--ny-pulse-red': 'pulseRed',
'--ny-pulse-green': 'pulseGreen',
'--ny-card-shadow': 'cardShadow',
'--ny-card-shadow-soft': 'cardShadowSoft',
'--ny-well-tint': 'wellTint'
};

export default {
id: 'newyear.scene',
widgets: ['startscreen', 'endscreen', 'bg'],

mount(api) {
let active = false;
const root = document.documentElement;

const ensureCss = () => {
if (document.getElementById(CSS_ID)) return;
const link = document.createElement('link');
link.id = CSS_ID;
link.rel = 'stylesheet';
link.href = new URL('./scene.css', import.meta.url).href;
link.onerror = () => console.warn(`${LOG} scene.css не загрузился — фон останется штатным`);
document.head.appendChild(link);
};

const applyVars = () => {
for (const [cssName, key] of Object.entries(VARS)) {
const value = NEWYEAR_SCENE[key];
if (typeof value === 'string' && value) root.style.setProperty(cssName, value);
}
};

const clearVars = () => {
for (const cssName of Object.keys(VARS)) root.style.removeProperty(cssName);
};

const enable = () => {
ensureCss();
applyVars();
root.classList.add(CLASS_NAME);
console.log(`${LOG} праздничный фон включён (${api.widgetId})`);
};

const disable = () => {
root.classList.remove(CLASS_NAME);
clearVars();
};

return {
update(config) {
try {
const on = Boolean(config && config.theme && config.theme.id === NEWYEAR_ID);
if (on === active) return;
active = on;
if (on) enable();
else {
disable();
console.log(`${LOG} праздничный фон выключен (${api.widgetId})`);
}
} catch (e) {
console.warn(`${LOG} update упал:`, e);
}
},
destroy() {
try { disable(); } catch (e) { /* страница уходит */ }
active = false;
}
};
}
};