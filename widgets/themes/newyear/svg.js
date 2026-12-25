// ФАЙЛ: widgets/themes/newyear/svg.js
/* ФАЙЛ: widgets/themes/newyear/svg.js — v1
 * ОБЩИЕ SVG-ПРИМИТИВЫ НОВОГОДНЕГО ДЕКОРА.
 *
 * Вынесено из frame.js v5 без изменения значений. Единственная копия:
 * frame.js (гирлянда, мишура, снежная шапка рамки) и pills.js (шапки капсул
 * таймера и шкалы цели) импортируют отсюда — дублировать PRNG и форматтеры
 * по модулям нельзя, они обязаны давать одинаковую геометрию.
 *
 * Модуль чистый: без DOM и без состояния.
 */

/** Детерминированный PRNG: геометрия стабильна между перезагрузками. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const f1 = (n) => Number(n).toFixed(1);
export const f2 = (n) => Number(n).toFixed(2);
export const rad = (deg) => (deg * Math.PI) / 180;

/**
 * Четырёхлучевая искра. Класс параметризован: рамка использует ny-spark,
 * капсулы — ny-pspark (свои keyframes и пороги в各自的 CSS-файле).
 * Ни gradient, ни id внутри — коллизий идентификаторов между SVG нет.
 */
export function spark(x, y, delay, seconds, scale, className = 'ny-spark') {
  const s = scale || 1;
  return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f2(s)})"><path class="${className}" style="--d:${delay}s;--dur:${seconds}s" d="M0 -6 L1.5 -1.5 L6 0 L1.5 1.5 L0 6 L-1.5 1.5 L-6 0 L-1.5 -1.5 Z" fill="#ffffff"/></g>`;
}