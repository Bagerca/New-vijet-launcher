// ФАЙЛ: widgets/shared/core/sleep.js
/* ФАЙЛ: widgets/shared/core/sleep.js — v1
* «СОН» НЕАКТИВНОЙ СЦЕНЫ.
*
* Проблема: все 18 браузер-источников живут постоянно (shutdown:false — так
* гасится мерцание при смене сцен). Их CSS-анимации крутятся даже тогда, когда
* сцена не в эфире: замер показал 185 анимаций в 9 процессах круглосуточно.
*
* Решение: сервер знает активную сцену и рассылает SCENE_ACTIVE со списком
* виджетов этой сцены. Виджет, которого в списке нет, ставит класс
* html.sp-asleep — а widgets/shared/sleep.css ставит его анимации на
* animation-play-state: paused. Композитор перестаёт производить кадры.
*
* ЧЕГО МЫ СОЗНАТЕЛЬНО НЕ ДЕЛАЕМ:
*   • не выгружаем страницу и не трогаем shutdown — мерцание вернулось бы;
*   • не останавливаем heartbeat, WebSocket и выборы мастера — это жизненная
*     линия виджета, она обязана работать в любом состоянии;
*   • не лезем в чужие rAF-циклы: чужой код останавливать вслепую нельзя.
*     Виджет может сам отреагировать на callbacks.onSceneSleepChange.
*
* БЕЗОПАСНОСТЬ ПО УМОЛЧАНИЮ: неизвестная сцена (OBS закрыт, манифест не готов)
* и превью лаунчера НИКОГДА не спят. Погасший оверлей хуже лишнего CPU.
*/
const CSS_ID = 'sp-sleep-css';
const CLASS_NAME = 'sp-asleep';
const LOG = '[Sleep]';

export function createSleep(ctx) {
  const state = { asleep: false, scene: null, known: false, cssLoaded: false };

  function ensureCss() {
    if (state.cssLoaded || document.getElementById(CSS_ID)) { state.cssLoaded = true; return; }
    try {
      const link = document.createElement('link');
      link.id = CSS_ID;
      link.rel = 'stylesheet';
      // Относительно модуля: работает и по http:// (OBS), и по file:// (превью).
      link.href = new URL('../../shared/sleep.css', import.meta.url).href;
      link.onerror = () => console.warn(`${LOG} sleep.css не загрузился — анимации не встанут на паузу`);
      document.head.appendChild(link);
      state.cssLoaded = true;
    } catch (e) {
      console.warn(`${LOG} не удалось подключить sleep.css:`, e && e.message);
    }
  }

  function setAsleep(next, reason) {
    if (state.asleep === next) return;
    state.asleep = next;
    try { document.documentElement.classList.toggle(CLASS_NAME, next); }
    catch (e) { /* документ уходит */ }
    console.log(`${LOG} ${ctx.widgetId} (${ctx.source}) → ${next ? 'СОН' : 'АКТИВЕН'}${reason ? ` · ${reason}` : ''}`);
    try {
      const cb = ctx.callbacks.onSceneSleepChange;
      if (typeof cb === 'function') cb(next, { scene: state.scene, known: state.known });
    } catch (e) {
      console.error(`${LOG} onSceneSleepChange упал:`, e);
    }
  }

  /** Превью и неопознанные страницы не спят никогда. */
  function exempt() {
    return ctx.source === 'preview' || !ctx.widgetId || ctx.widgetId === 'unknown';
  }

  function apply(payload) {
    try {
      if (exempt()) { setAsleep(false, 'превью'); return; }
      const list = payload && Array.isArray(payload.widgets) ? payload.widgets : null;
      state.scene = (payload && payload.scene) || null;
      state.known = Boolean(list);
      if (!list) { setAsleep(false, 'сцена неизвестна'); return; }
      ensureCss();
      const present = list.some(id => String(id).toLowerCase() === ctx.widgetId);
      setAsleep(!present, state.scene ? `сцена «${state.scene}»` : '');
    } catch (e) {
      console.warn(`${LOG} apply упал, оставляю виджет активным:`, e && e.message);
      setAsleep(false, 'ошибка');
    }
  }

  function shutdown() {
    try { document.documentElement.classList.remove(CLASS_NAME); } catch (e) { /* ignore */ }
    state.asleep = false;
  }

  return {
    apply,
    shutdown,
    get asleep() { return state.asleep; },
    get scene() { return state.scene; },
    get known() { return state.known; }
  };
}