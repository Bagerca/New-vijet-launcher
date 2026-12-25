// ФАЙЛ: js/utils/visibleInterval.js
/* ФАЙЛ: js/utils/visibleInterval.js — v1
* ЕДИНАЯ ПОЛИТИКА ФОНОВЫХ ТИКОВ ДАШБОРДОВ.
*
* Зачем: тики дашбордов (setInterval(evaluate)) не должны работать в свёрнутом
* окне и должны мгновенно догонять состояние при возврате фокуса. Раньше эта
* логика была размазана по perfView; теперь один источник правды для всех.
*
* Контракт: visibleInterval(fn, ms) → dispose().
*  • fn вызывается по таймеру ТОЛЬКО когда document.hidden === false;
*  • при переходе hidden→visible fn вызывается сразу (catch-up), не ожидая тика;
*  • dispose() снимает таймер и слушатель, идемпотентен;
*  • ошибка fn логируется и не роняет цикл.
*/
export function visibleInterval(fn, ms) {
let disposed = false;
const step = () => {
if (disposed || document.hidden) return;
try { fn(); }
catch (e) { console.error('[visibleInterval] тик упал:', e); }
};
const onVisible = () => { if (!document.hidden) step(); };
const timer = setInterval(step, Math.max(16, Number(ms) || 1000));
document.addEventListener('visibilitychange', onVisible);
return () => {
if (disposed) return;
disposed = true;
clearInterval(timer);
document.removeEventListener('visibilitychange', onVisible);
};
}