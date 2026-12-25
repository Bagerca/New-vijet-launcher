// ФАЙЛ: widgets/shared/dashboardKit/index.js
/* ФАЙЛ: widgets/shared/dashboardKit/index.js — v2 (точка входа kit + идемпотентная загрузка стилей)
*
* НОВОЕ В v2:
*   Версия стилей поднята до v4 (фикс размера иконки в заголовке).
*   loadOneCss сверяет href существующего <link>: при смене версии стиль
*   перезагружается, а не остаётся закэшированным в <head> с прошлой версии.
*/
export { headerHtml, DashboardHeader } from './header.js';
export { CommandsDialog } from './commands.js';
export { stageHtml, DashboardStage } from './stage.js';

const KIT_CSS = { id: 'dk-css', href: 'widgets/shared/dashboardKit/styles.css?v4' };
const KIT_TIMEOUT = 3000;
let kitPromise = null;

function loadOneCss({ id, href }) {
  return new Promise((resolve) => {
    const existing = document.getElementById(id);
    if (existing) {
      // Версия стиля сменилась — перезагружаем тот же узел, иначе останется старый CSS.
      if (existing.getAttribute('href') !== href) {
        existing.dataset.loaded = '0';
        existing.addEventListener('load', () => { existing.dataset.loaded = '1'; resolve(true); }, { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        existing.setAttribute('href', href);
        return;
      }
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
    link.onerror = () => { console.error('[Kit:css] не загрузился:', href); link.remove(); resolve(false); };
    document.head.appendChild(link);
  });
}

export function preloadKit() {
  if (kitPromise) return kitPromise;
  const t0 = performance.now();
  const load = loadOneCss(KIT_CSS).then((ok) => {
    if (ok) console.log(`[Kit:css] стили готовы за ${Math.round(performance.now() - t0)}мс`);
    return ok;
  });
  let timer = null;
  const guard = new Promise((resolve) => { timer = setTimeout(() => { console.warn('[Kit:css] таймаут'); resolve(false); }, KIT_TIMEOUT); });
  kitPromise = Promise.race([load, guard]).then((ok) => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!ok) kitPromise = null;
    return ok;
  });
  return kitPromise;
}