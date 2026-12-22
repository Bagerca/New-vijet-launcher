// ФАЙЛ: widgets/shared/core/env.js
/* ФАЙЛ: widgets/shared/core/env.js — v1
* ОКРУЖЕНИЕ РАНТАЙМА ВИДЖЕТА. Чистый модуль констант и хелперов.
*
* Здесь нет состояния и нет побочных эффектов, кроме вычисления identity
* при загрузке (один раз на страницу). Домены (config/bus/tmi/emotes)
* импортируют отсюда только константы и fetchJsonSafe — друг друга они
* не импортируют (композиция через фасад WidgetCore.js).
*/
import { PROTOCOL_VERSION } from '../../../data/configContract.js';

/* Identity страницы. Вычисляется один раз при загрузке модуля. */
export const INSTANCE_ID = Math.random().toString(36).substring(2, 9);
export const IS_LOCAL_FILE = window.location.protocol === 'file:';
export const HOST = window.location.host || 'localhost:42069';
export const IS_PREVIEW = window.location.search.includes('preview=1');
export const PROTO = PROTOCOL_VERSION;

/* Ключи общей шины localStorage. */
export const CONFIG_KEY = 'stream_pack_config';
export const ACTION_KEY = 'stream_pack_action';

/* Тайминги протокола и рантайма. */
export const FOLLOW_POLL_MS = 60000;
export const ROSTER_TTL = 20000;
export const HELLO_MS = 5000;
export const ELECTION_MS = 2000;
export const WS_MIN_MS = 1000;
export const WS_MAX_MS = 15000;
export const WRITE_COALESCE_MS = 60;
export const PERSIST_DEBOUNCE_MS = 800;
export const EMOTE_CACHE_TTL = 6 * 3600 * 1000;
export const HTTP_TIMEOUT_MS = 9000;

/** id виджета из URL: /widgets/<id>/index.html или /<id>/index.html. */
export function detectWidgetId() {
try {
const m = window.location.pathname.match(/\/([a-z0-9_-]+)\/index\.html$/i);
if (m) return m[1].toLowerCase();
} catch (e) { /* нестандартный путь */ }
return 'unknown';
}

/** fetch JSON с таймаутом. Никогда не бросает — возвращает null при любой ошибке. */
export async function fetchJsonSafe(url, timeoutMs = HTTP_TIMEOUT_MS) {
const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, timeoutMs) : null;
try {
const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
if (!res.ok) return null;
return await res.json();
} catch (e) {
return null;
} finally {
if (timer) clearTimeout(timer);
}
}