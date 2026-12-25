// ФАЙЛ: widgets/shared/linkPreview.js
/* ФАЙЛ: widgets/shared/linkPreview.js — v1
 * КЛИЕНТ ОБЩЕГО ХАБА ПРЕДПОКАЗА ССЫЛОК.
 *
 * Единственная точка получения карточки ссылки из виджетов и дашбордов.
 * Метаданные собирает сервер (backend/linkPreview.js): браузер не может
 * прочитать чужой OpenGraph из-за CORS, а плодить запросы по оверлеям
 * проект уже научился не делать (см. twitchHub.js / emoteService.js).
 *
 * ГАРАНТИИ:
 *   • single-flight: одна ссылка — один запрос на страницу;
 *   • RAM-кэш 30 мин на успех, 60 с на отказ;
 *   • откат на прямой YouTube oEmbed, если хаб недоступен (file://-превью,
 *     старый сервер, офлайн) с cooldown 30 с;
 *   • НИКОГДА не бросает: null → вызывающий рисует запасную карточку.
 *
 * Нормализованная карточка:
 *   { ok, url, kind, host, siteName, title, description, author, thumbnail, duration }
 */
const IS_LOCAL_FILE = window.location.protocol === 'file:';
const HUB_BASE = (() => {
  try {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      return window.location.origin;
    }
  } catch (e) { /* ignore */ }
  return 'http://localhost:42069';
})();

const TTL_OK_MS = 30 * 60 * 1000;
const TTL_MISS_MS = 60 * 1000;
const HTTP_TIMEOUT_MS = 9000;
const HUB_COOLDOWN_MS = 30000;
const MAX_CACHED = 200;

const cache = new Map();     // url → { ts, data|null }
const inflight = new Map();  // url → Promise
let hubDownUntil = 0;
let hubWarned = false;
const stats = { hub: 0, direct: 0, hits: 0, failures: 0 };

function normalizeUrl(raw) {
  const s = String(raw || '').trim().replace(/[.,!?;:)\]]+$/, '');
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href;
  } catch (e) { return null; }
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; }
}

async function fetchJson(url) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, HTTP_TIMEOUT_MS) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : {});
    if (!res.ok && res.status !== 400) return null;
    return await res.json();
  } catch (e) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Приведение ответа хаба к единому виду. Тексты уже вычищены сервером. */
function fromHub(data, url) {
  if (!data || typeof data !== 'object') return null;
  if (!data.ok) return { ok: false, url, host: data.host || hostOf(url), kind: data.kind || 'page', error: data.error || '' };
  return {
    ok: true,
    url: data.url || url,
    kind: String(data.kind || 'page'),
    host: String(data.host || hostOf(url)),
    siteName: String(data.siteName || data.host || hostOf(url)),
    title: String(data.title || ''),
    description: String(data.description || ''),
    author: String(data.author || ''),
    thumbnail: String(data.thumbnail || ''),
    duration: String(data.duration || '')
  };
}

/** Прямой oEmbed — последний шанс для автономного превью лаунчера. */
async function directYouTube(url) {
  const m = /(?:v=|youtu\.be\/|embed\/|shorts\/|live\/|v\/)([\w-]{11})/.exec(url);
  if (!m) return null;
  const id = m[1];
  const data = await fetchJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`);
  if (!data || !data.title) return null;
  return {
    ok: true,
    url,
    kind: 'youtube',
    host: hostOf(url),
    siteName: 'YouTube',
    title: String(data.title),
    description: '',
    author: String(data.author_name || ''),
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    duration: ''
  };
}

function markHubDown(reason) {
  hubDownUntil = Date.now() + HUB_COOLDOWN_MS;
  if (!hubWarned) {
    hubWarned = true;
    console.warn(`[LinkPreview] Хаб недоступен (${reason}) — перехожу на прямой oEmbed на ${Math.round(HUB_COOLDOWN_MS / 1000)} с`);
  }
}

async function resolve(url) {
  if (!IS_LOCAL_FILE && Date.now() > hubDownUntil) {
    stats.hub++;
    const data = await fetchJson(`${HUB_BASE}/api/link-preview?url=${encodeURIComponent(url)}`);
    const card = fromHub(data, url);
    if (card) { hubWarned = false; return card; }
    markHubDown('нет ответа /api/link-preview');
  }
  stats.direct++;
  return directYouTube(url);
}

function trim() {
  if (cache.size <= MAX_CACHED) return;
  const sorted = [...cache.entries()].sort((a, b) => a[1].ts - b[1].ts);
  const remove = cache.size - MAX_CACHED;
  for (let i = 0; i < remove; i++) cache.delete(sorted[i][0]);
}

export const LinkPreview = {
  /**
   * Карточка ссылки. Никогда не бросает.
   * @param {string} rawUrl
   * @returns {Promise<object|null>} null — данных нет, рисуем запасной вид
   */
  async get(rawUrl) {
    const url = normalizeUrl(rawUrl);
    if (!url) return null;
    const entry = cache.get(url);
    if (entry) {
      const ttl = entry.data && entry.data.ok ? TTL_OK_MS : TTL_MISS_MS;
      if (Date.now() - entry.ts < ttl) { stats.hits++; return entry.data; }
    }
    if (inflight.has(url)) return inflight.get(url);
    const task = (async () => {
      try {
        const data = await resolve(url);
        if (!data || !data.ok) stats.failures++;
        cache.set(url, { ts: Date.now(), data: data || null });
        trim();
        return data || null;
      } catch (e) {
        stats.failures++;
        console.warn('[LinkPreview] get упал:', url, e && e.message);
        return entry ? entry.data : null;
      } finally {
        inflight.delete(url);
      }
    })();
    inflight.set(url, task);
    return task;
  },

  /** Синхронный доступ к уже загруженной карточке — мгновенная первая отрисовка. */
  cached(rawUrl) {
    const url = normalizeUrl(rawUrl);
    if (!url) return null;
    const entry = cache.get(url);
    return entry ? entry.data : null;
  },

  /** Прогрев: не блокирует, результат ляжет в кэш. */
  warm(rawUrl) { this.get(rawUrl).catch(() => {}); },

  status() {
    return { base: HUB_BASE, localFile: IS_LOCAL_FILE, hubAvailable: Date.now() > hubDownUntil, cached: cache.size, inflight: inflight.size, ...stats };
  }
};