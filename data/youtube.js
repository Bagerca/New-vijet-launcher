/* ФАЙЛ: data/youtube.js — v1
 * ЕДИНЫЙ ПАРСЕР ССЫЛОК YOUTUBE. Единственный источник правды для плеера и медиа.
 *
 * Было четыре копии с дрейфом: плеер (backend + widgets/player) не принимал
 * legacy-формат /v/ID, медиа (script + dashboard/library) принимал.
 * Теперь regex живёт здесь, все потребители импортируют отсюда.
 *
 * ВАЖНО: модуль намеренно без зависимостей и без обращений к window/fs —
 * его читают ОБА рантайма: браузер (import) и Node-бэкенд (dynamic import
 * через backend/utils/youtube.js). Тот же паттерн, что у configContract.js.
 *
 * Две функции, потому что задачи разные:
 *   parseYouTube   — очередь плеера: плейлист важнее видео (?list= выигрывает);
 *   youTubeVideoId — карточка медиа: нужен именно ID видео, даже если в ссылке есть list.
 */

/** Видео: watch?v=, youtu.be/, embed/, shorts/, live/ и legacy /v/. */
const VIDEO_RE = /(?:v=|youtu\.be\/|embed\/|shorts\/|live\/|v\/)([\w-]{11})/;
/** Плейлист: ?list= или &list=. */
const LIST_RE = /[?&]list=([^#&?]+)/;
/** Голый ID видео ровно из 11 допустимых символов. */
const BARE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function text(input) {
  if (input === null || input === undefined) return '';
  return String(input).trim();
}

/**
 * ID видео из ссылки или голого ID. Плейлист-ссылка без видео даёт null.
 * @param {string} input
 * @returns {string|null}
 */
export function youTubeVideoId(input) {
  const s = text(input);
  if (!s) return null;
  const m = s.match(VIDEO_RE);
  if (m) return m[1];
  if (BARE_ID_RE.test(s)) return s;
  return null;
}

/**
 * Разбор для очереди: плейлист приоритетнее видео (как в !play/?list=).
 * @param {string} input
 * @returns {{type: 'playlist'|'video', id: string}|null}
 */
export function parseYouTube(input) {
  const s = text(input);
  if (!s) return null;
  const list = s.match(LIST_RE);
  if (list) return { type: 'playlist', id: list[1] };
  const id = youTubeVideoId(s);
  if (id) return { type: 'video', id };
  return null;
}

/** Алиас для потребителей, исторически называвших функцию youTubeId. */
export const youTubeId = youTubeVideoId;