// ФАЙЛ: js/views/perf/constants.js
/* ФАЙЛ: js/views/perf/constants.js — v1
* КОНСТАНТЫ ЭКРАНА «ПРОИЗВОДИТЕЛЬНОСТЬ».
* Единственное место для таймингов, ключей storage, порогов диагностики
* и лимитов строк. Тюнинг инструмента не требует правок логики или разметки.
*/

export const PING_URL = 'http://127.0.0.1:42069/api/ping';
export const TICK_MS = 1000;
export const FETCH_TIMEOUT = 2500;
export const BARS = 60;

/** v2: форма отчёта изменилась (дельты окна, зонд) — старые слоты не совместимы. */
export const REPORTS_KEY = 'sp_perf_reports_v2';

export const DURATIONS = [15, 30, 60];
export const DEFAULT_DURATION = 30;

/** Зонд считается свежим 30 с; после половины TTL строка помечается протухшей. */
export const PROBE_TTL = 30000;
export const PROBE_ROWS = 14;
export const TOP_ROWS = 8;

/** Телеметрия — это *_STATE, но не *_REQUEST_STATE (запрос состояния). */
export const TELEMETRY_RE = /_STATE$/;
export const REQUEST_RE = /_REQUEST_STATE$/;

/** Пороги диагностики: анимации композитора и блокировки main-thread. */
export const ANIMS_WARN = 60;
export const LOAD_WARN = 8;