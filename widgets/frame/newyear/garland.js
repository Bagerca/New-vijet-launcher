// ФАЙЛ: widgets/frame/newyear/garland.js
/* ФАЙЛ: widgets/frame/newyear/garland.js — v1
* НОВОГОДНЯЯ ГИРЛЯНДА НА РАМКЕ ВЕБКИ. Самодостаточный декоративный слой.
*
* Принципы:
*   • Ядро не меняется: модуль подключается ПОСЛЕ script.js (порядок module-скриптов
*     гарантирован документом) и ОБорачивает существующий onConfigUpdate WidgetCore,
*     СОХРАНЯЯ оригинальный колбэк (документированный декоратор, не monkey-patch вслепую).
*   • Активация из конфига: theme.id === 'newyear' (ключ пишет themeManager лаунчера).
*     Выключение → DOM удаляется. Видимость рамки (isVisible) гирлянда наследует:
*     слой живёт ВНУТРИ #webcam-container, opacity контейнера скрывает и её.
*   • Мигание — ТОЛЬКО CSS (keyframes + индивидуальный --ny-delay): ноль JS-таймеров,
*     ноль rAF → нулевая нагрузка и никаких утечек в long-running OBS.
*   • prefers-reduced-motion → ровное свечение без мигания (garland.css).
*   • Свечение — SVG radialGradient-ореолы вместо анимации filter: дешевле для CEF.
*
* Палитра и ритм — из data/themes/newyear.js (без хардкода цветов).
*/
import { WidgetCore } from '../../shared/WidgetCore.js';
import { isNewYearActive, NEWYEAR_GARLAND } from '../../../data/themes/newyear.js';

const LOG = '[Garland]';
const ROOT_ID = 'ny-garland';
const CSS_ID = 'ny-garland-css';

/* Геометрия: контейнер рамки фиксирован 1280×720 (widgets/frame/style.css). */
const VIEW_W = 1280;
const VIEW_H = 96;
const ANCHOR_Y = 10;      // высота креплений провода
const SAG_CTRL_Y = 46;    // контрольная точка провиса (квадратичная кривая)
const HANG = 13;          // длина подвеса лампочки от провода
const BULB_R = 7;         // радиус колбы
const HALO_R = 13;        // радиус ореола свечения

let mounted = false;

function fmt(n) { return Number(n).toFixed(1); }

function ensureCss() {
if (document.getElementById(CSS_ID)) return;
const link = document.createElement('link');
link.id = CSS_ID;
link.rel = 'stylesheet';
link.href = new URL('./garland.css', import.meta.url).href;
link.onerror = () => console.warn(`${LOG} garland.css не загрузился — слой останется без анимации`);
document.head.appendChild(link);
}

/** Точка квадратичной кривой провиса: P0=(x0,ANCHOR_Y), C=(mid,SAG_CTRL_Y), P1=(x1,ANCHOR_Y). */
function sagPoint(x0, x1, t) {
const cx = (x0 + x1) / 2;
const mt = 1 - t;
return {
x: mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
y: mt * mt * ANCHOR_Y + 2 * mt * t * SAG_CTRL_Y + t * t * ANCHOR_Y
};
}

function buildSvg() {
const g = NEWYEAR_GARLAND;
const segments = Math.max(1, Number(g.segments) || 4);
const perSeg = Math.max(1, Number(g.bulbsPerSegment) || 5);
const bulbs = Array.isArray(g.bulbs) && g.bulbs.length ? g.bulbs : ['#ffc857'];
const wire = String(g.wire || '#1d4d33');
const dur = Number(g.blinkSeconds) || 1.8;
const stagger = Number(g.staggerSeconds) || 0.13;
const segW = VIEW_W / segments;

// Ореолы: по одному radialGradient на цвет палитры
const defs = bulbs.map((c, i) => `
<radialGradient id="ny-hg-${i}" cx="50%" cy="50%" r="50%">
<stop offset="0%" stop-color="${c}" stop-opacity="0.9"/>
<stop offset="55%" stop-color="${c}" stop-opacity="0.3"/>
<stop offset="100%" stop-color="${c}" stop-opacity="0"/>
</radialGradient>`).join('');

// Провод с провисами
let wirePath = `M 0 ${ANCHOR_Y}`;
for (let s = 0; s < segments; s++) {
const x0 = s * segW;
const x1 = x0 + segW;
wirePath += ` Q ${fmt(x0 + segW / 2)} ${SAG_CTRL_Y} ${fmt(x1)} ${ANCHOR_Y}`;
}

// Лампочки: равномерные позиции по параметру кривой, фаза мигания — бегущая волна
let bulbMarkup = '';
let index = 0;
for (let s = 0; s < segments; s++) {
const x0 = s * segW;
const x1 = x0 + segW;
for (let j = 0; j < perSeg; j++) {
const t = (j + 1) / (perSeg + 1);
const p = sagPoint(x0, x1, t);
const colorIdx = index % bulbs.length;
const color = bulbs[colorIdx];
const cy = p.y + HANG;
const delay = -(index * stagger).toFixed(2);
bulbMarkup += `
<g class="ny-bulb" style="--ny-delay:${delay}s;--ny-dur:${dur}s">
<line x1="${fmt(p.x)}" y1="${fmt(p.y)}" x2="${fmt(p.x)}" y2="${fmt(cy - BULB_R)}" stroke="${wire}" stroke-width="1.6"/>
<rect x="${fmt(p.x - 2.5)}" y="${fmt(p.y - 2)}" width="5" height="6" rx="1.5" fill="${wire}"/>
<circle class="ny-halo" cx="${fmt(p.x)}" cy="${fmt(cy)}" r="${HALO_R}" fill="url(#ny-hg-${colorIdx})"/>
<circle class="ny-core" cx="${fmt(p.x)}" cy="${fmt(cy)}" r="${BULB_R}" fill="${color}"/>
<circle cx="${fmt(p.x - 2.2)}" cy="${fmt(cy - 2.4)}" r="2" fill="#ffffff" opacity="0.55"/>
</g>`;
index++;
}
}

return `
<svg id="${ROOT_ID}" class="ny-garland" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" width="${VIEW_W}" height="${VIEW_H}" aria-hidden="true" focusable="false">
<defs>${defs}</defs>
<path d="${wirePath}" fill="none" stroke="${wire}" stroke-width="3" stroke-linecap="round"/>
${bulbMarkup}
</svg>`;
}

function mount() {
if (mounted || document.getElementById(ROOT_ID)) { mounted = true; return; }
const host = document.getElementById('webcam-container');
if (!host) {
console.warn(`${LOG} #webcam-container не найден — гирлянда не смонтирована (повторю при следующем апдейте конфига)`);
return;
}
ensureCss();
host.insertAdjacentHTML('beforeend', buildSvg());
mounted = true;
console.log(`${LOG} гирлянда включена 🎄 (${NEWYEAR_GARLAND.segments * NEWYEAR_GARLAND.bulbsPerSegment} лампочек, CSS-анимация)`);
}

function unmount() {
const el = document.getElementById(ROOT_ID);
if (el) el.remove();
if (mounted) console.log(`${LOG} гирлянда выключена, DOM очищен`);
mounted = false;
}

function apply(config) {
try {
if (isNewYearActive(config)) mount();
else unmount();
} catch (e) {
console.warn(`${LOG} apply упал:`, e);
}
}

/* ---------- подписка на конфиг: декоратор с сохранением оригинала ----------
* ВАЖНО: этот модуль обязан исполняться ПОСЛЕ widgets/frame/script.js
* (порядок <script type="module"> в index.html). Тогда WidgetCore.init уже
* вызван и callbacks.onConfigUpdate содержит колбэк рамки/лисы. */
try {
if (!WidgetCore._inited) {
console.warn(`${LOG} WidgetCore ещё не инициализирован — проверь порядок скриптов в index.html (script.js должен идти первым)`);
}
const prev = WidgetCore.callbacks.onConfigUpdate;
WidgetCore.callbacks.onConfigUpdate = (config) => {
try {
if (typeof prev === 'function') prev(config);
} catch (e) {
console.error(`${LOG} исходный onConfigUpdate рамки упал:`, e);
}
apply(config);
};
} catch (e) {
console.error(`${LOG} не удалось подписаться на конфиг:`, e);
}

// Первичное применение: к моменту нашего запуска локальный снапшот уже применён.
apply(WidgetCore.globalConfig);

window.addEventListener('pagehide', unmount);
console.log(`${LOG} модуль новогодней темы загружен`);