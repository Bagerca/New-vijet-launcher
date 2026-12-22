// ФАЙЛ: widgets/shared/core/perf.js
/* ФАЙЛ: widgets/shared/core/perf.js — v2
* ПАССИВНЫЙ ЗОНД СОСТОЯНИЯ СТРАНИЦЫ ВИДЖЕТА.
*
* НОВОЕ В v2 (пункт C):
*   anims теперь считает ТОЛЬКО крутящиеся анимации (playState === 'running').
*   Раньше в счёт попадали и завершённые fill-forwards, и поставленные на паузу
*   сном сцены — метрика показывала «сколько анимаций объявлено», а не
*   «сколько работы композитор делает каждый кадр». Для замера нагрева нужна
*   вторая. Полное число сохранено рядом как animsTotal.
*   Добавлен флаг asleep — видно, что виджет вне активной сцены.
*
*   ⚠️ СЕМАНТИКА anims ИЗМЕНИЛАСЬ. Отчёты, снятые до v2, содержат «все анимации».
*   Сравнивать их с новыми напрямую нельзя — снимите свежий базлайн.
*
* ПРИНЦИП «ИНСТРУМЕНТ НЕ ДОЛЖЕН ГРЕТЬ» (сохранён):
*   • НИ ОДНОГО нового таймера и НИ ОДНОГО rAF-цикла: зонд вызывается в момент,
*     когда виджет УЖЕ строит свой heartbeat-payload;
*   • longtask собирается пассивным PerformanceObserver;
*   • тяжёлые чтения защищены минимальным интервалом.
*
* ЧЕГО НЕ ИЗМЕРЯЕТ: растеризацию GPU. Стоимость blur / backdrop-filter видна
* только по ЦП/ГП процессов obs-browser-page в Диспетчере задач.
*/

const LONG_TASK_THRESHOLD_MS = 50;
const MIN_SAMPLE_GAP_MS = 900;
const SLEEP_CLASS = 'sp-asleep';

const state = {
  observer: null,
  observerTried: false,
  supported: false,
  tasks: 0,
  blockedMs: 0,
  maxTaskMs: 0,
  windowStart: 0,
  lastSample: null,
  lastHeavy: 0,
  heavy: { anims: null, animsTotal: null, nodes: null, heapMb: null }
};

function now() {
  try { return performance.now(); } catch (e) { return Date.now(); }
}

function round1(v) { return Math.round(v * 10) / 10; }

/** Ленивое создание наблюдателя. Один раз на страницу, без побочных таймеров. */
function ensureObserver() {
  if (state.observerTried) return;
  state.observerTried = true;
  if (typeof PerformanceObserver !== 'function') {
    console.warn('[Perf] PerformanceObserver недоступен — зонд отдаст только анимации и DOM');
    return;
  }
  const onEntries = (list) => {
    try {
      for (const entry of list.getEntries()) {
        const dur = Number(entry.duration) || 0;
        state.tasks++;
        state.blockedMs += Math.max(0, dur - LONG_TASK_THRESHOLD_MS);
        if (dur > state.maxTaskMs) state.maxTaskMs = dur;
      }
    } catch (e) { /* зонд не имеет права ронять виджет */ }
  };
  try {
    state.observer = new PerformanceObserver(onEntries);
    try {
      state.observer.observe({ type: 'longtask', buffered: true });
    } catch (e) {
      state.observer.observe({ entryTypes: ['longtask'] });
    }
    state.supported = true;
  } catch (e) {
    state.observer = null;
    state.supported = false;
    console.warn('[Perf] longtask не поддерживается этим рантаймом:', e && e.message);
  }
}

/** Тяжёлые чтения с защитой от слишком частого вызова. */
function readHeavy(t) {
  if (t - state.lastHeavy < MIN_SAMPLE_GAP_MS) return state.heavy;
  state.lastHeavy = t;
  const out = { anims: null, animsTotal: null, nodes: null, heapMb: null };
  try {
    if (typeof document.getAnimations === 'function') {
      const list = document.getAnimations();
      out.animsTotal = list.length;
      out.anims = list.reduce((n, a) => n + (a.playState === 'running' ? 1 : 0), 0);
    }
  } catch (e) { /* SVG/CEF может не отдать список — это не ошибка */ }
  try {
    out.nodes = document.getElementsByTagName('*').length;
  } catch (e) { /* документ уходит */ }
  try {
    const mem = performance.memory;
    if (mem && Number.isFinite(mem.usedJSHeapSize)) {
      out.heapMb = Math.round(mem.usedJSHeapSize / 1048576 * 10) / 10;
    }
  } catch (e) { /* performance.memory не везде доступен */ }
  state.heavy = out;
  return out;
}

export const perfProbe = {
  /** Признак поддержки longtask — для строки диагностики в интерфейсе. */
  get supported() { ensureObserver(); return state.supported; },

  /**
  * Снимок и сброс окна. Вызывается ровно там, где виджет уже отправляет *_STATE.
  * @returns {object|null} компактный payload либо null при сбое
  */
  sample() {
    try {
      ensureObserver();
      const t = now();
      if (!state.windowStart) state.windowStart = t;
      const win = Math.max(1, t - state.windowStart);
      const heavy = readHeavy(t);
      const blocked = state.supported ? state.blockedMs : null;
      const payload = {
        load: blocked === null ? null : round1(Math.min(100, (blocked / win) * 100)),
        tasks: state.supported ? state.tasks : null,
        maxTask: state.supported ? Math.round(state.maxTaskMs) : null,
        anims: heavy.anims,
        animsTotal: heavy.animsTotal,
        nodes: heavy.nodes,
        heapMb: heavy.heapMb,
        hidden: Boolean(document.hidden),
        asleep: Boolean(document.documentElement.classList.contains(SLEEP_CLASS)),
        win: Math.round(win)
      };
      state.tasks = 0;
      state.blockedMs = 0;
      state.maxTaskMs = 0;
      state.windowStart = t;
      state.lastSample = payload;
      return payload;
    } catch (e) {
      console.warn('[Perf] sample упал:', e && e.message);
      return null;
    }
  },

  /** Последний снимок без сброса окна — для отладочных индикаторов. */
  peek() { return state.lastSample; },

  shutdown() {
    try { if (state.observer) state.observer.disconnect(); } catch (e) { /* ignore */ }
    state.observer = null;
  }
};