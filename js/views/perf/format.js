// ФАЙЛ: js/views/perf/format.js
/* ФАЙЛ: js/views/perf/format.js — v1
* ЧИСТЫЕ ФОРМАТТЕРЫ. Без DOM и без состояния.
* Используются разметкой (template), апдейтерами (dom) и сериализацией отчётов.
*/
import { icons } from '../../utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');

export const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const n1 = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);

export const int = (v) => (Number(v) || 0).toLocaleString('ru-RU');

export const kb = (bytes) => {
  const b = Number(bytes) || 0;
  return b >= 1048576 ? `${n1(b / 1048576)} МБ` : `${Math.round(b / 1024)} КБ`;
};

export const dash = (v) => (v === null || v === undefined ? '—' : String(v));

export function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  } catch (e) { return '—'; }
}