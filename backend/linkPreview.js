// ФАЙЛ: backend/linkPreview.js
/* ФАЙЛ: backend/linkPreview.js — v1
 * ЕДИНЫЙ СЕРВЕРНЫЙ ХАБ ПРЕДПОКАЗА ССЫЛОК.
 *
 * ЗАЧЕМ НА БЭКЕНДЕ:
 *   Карточку ссылки рисуют чат в OBS, превью дашборда и детальный осмотр —
 *   три+ страницы. Браузер не может прочитать OpenGraph чужого сайта (CORS),
 *   а 18 оверлеев, каждый со своим запросом, — это тот самый залп, ради которого
 *   когда-то появился emoteService. Поэтому метаданные тянет ОДИН сервер,
 *   а клиенты берут готовое по /api/link-preview.
 *
 * ГАРАНТИИ:
 *   • single-flight: параллельные запросы одной ссылки ждут один промис;
 *   • кэш 6 ч на успех, 60 с на неудачу + stale-while-error (сеть моргнула —
 *     отдаём прошлую карточку, а не пустоту);
 *   • SSRF-защита общая с imgproxy (utils/safeUrl.js): приватные адреса недоступны;
 *   • таймаут и лимит размера на каждый upstream, ошибка одного источника
 *     не ломает остальные;
 *   • модуль НИКОГДА не бросает наружу — всегда возвращает результат.
 *
 * ИСТОЧНИКИ:
 *   YouTube — oEmbed (надёжный заголовок/автор/обложка) + страница ролика
 *   ради описания и длительности. Страница может не отдаться (консент, редирект,
 *   таймаут) — это НЕ ломает карточку: остаётся oEmbed-версия.
 *   Прочие сайты — OpenGraph (og:title/description/image/site_name) с откатом
 *   на <title> и meta[name=description].
 *
 * Разбор ссылок YouTube делегирован единому парсеру data/youtube.js через
 * мост backend/utils/youtube.js — своей копии regex здесь нет и быть не может.
 */
const https = require('https');
const http = require('http');
const youtube = require('./utils/youtube');
const { parsePublicUrl, publicHost } = require('./utils/safeUrl');

const TTL_OK_MS = 6 * 3600 * 1000;
const TTL_MISS_MS = 60 * 1000;
const MAX_CACHE = 300;
const TIMEOUT_MS = 7000;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const MAX_URL_LEN = 2048;
const TITLE_MAX = 160;
const DESC_MAX = 240;
const AUTHOR_MAX = 80;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

const cache = new Map();     // href → { ts, data }
const inflight = new Map();  // href → Promise
const stats = { requests: 0, hits: 0, youtube: 0, pages: 0, failures: 0, served: 0 };

/* ------------------------------------------------------------------ текст */
function decodeEntities(raw) {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (m, d) => {
      const n = Number(d);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => {
      const n = parseInt(h, 16);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    });
}

/** Наружу уходит только чистый текст: теги вырезаны, пробелы схлопнуты. */
function plain(raw, max) {
  return decodeEntities(String(raw || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function metaContent(html, key) {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, 'i').exec(html);
  if (a) return a[1];
  const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, 'i').exec(html);
  return b ? b[1] : '';
}

function titleOf(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? m[1] : '';
}

function absoluteUrl(raw, base) {
  try { return new URL(String(raw || ''), base).href; } catch (e) { return ''; }
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (!s) return '';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(r)}` : `${m}:${p(r)}`;
}

/* --------------------------------------------------------------- транспорт */
function request(url, { limit, redirectsLeft }, resolveWith) {
  return new Promise((resolve) => {
    const u = parsePublicUrl(url);
    if (!u) { resolve(null); return; }
    const mod = u.protocol === 'https:' ? https : http;
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const req = mod.get(u, { headers: { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'ru,en;q=0.8' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) { finish(null); return; }
        const next = absoluteUrl(res.headers.location, u.href);
        if (!next) { finish(null); return; }
        request(next, { limit, redirectsLeft: redirectsLeft - 1 }, resolveWith).then(finish);
        return;
      }
      if (status !== 200) { res.resume(); finish(null); return; }
      const chunks = [];
      let total = 0;
      res.on('data', (c) => {
        total += c.length;
        chunks.push(c);
        if (total > limit) { res.destroy(); finish(resolveWith(Buffer.concat(chunks).toString('utf8'), u.href)); }
      });
      res.on('end', () => finish(resolveWith(Buffer.concat(chunks).toString('utf8'), u.href)));
      res.on('error', () => finish(null));
    });
    req.on('error', () => finish(null));
    req.setTimeout(TIMEOUT_MS, () => { req.destroy(); finish(null); });
  });
}

const fetchText = (url) => request(url, { limit: MAX_HTML_BYTES, redirectsLeft: MAX_REDIRECTS }, (text) => text);
const fetchJson = (url) => request(url, { limit: 256 * 1024, redirectsLeft: 2 }, (text) => {
  try { return JSON.parse(text); } catch (e) { return null; }
});

/* ---------------------------------------------------------------- разбор */
function cleanUrl(raw) {
  const s = String(raw || '').trim().replace(/[.,!?;:)\]]+$/, '');
  if (!s || s.length > MAX_URL_LEN) return null;
  return parsePublicUrl(s);
}

function isYouTubeHost(host) {
  return /(^|\.)youtube\.com$/.test(host) || /(^|\.)youtu\.be$/.test(host) || host === 'youtube-nocookie.com';
}

function fail(u, error) {
  return {
    ok: false,
    url: u.href,
    host: publicHost(u.hostname),
    kind: 'page',
    error: String(error || 'не удалось получить превью').slice(0, 160),
    ts: Date.now()
  };
}

async function youtubePreview(u, videoId, parsed) {
  const listId = parsed && parsed.type === 'playlist' ? parsed.id : '';
  const watchUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`;
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

  // Страница нужна только ради описания и длительности — oEmbed их не отдаёт.
  const [oembed, html] = await Promise.all([
    fetchJson(oembedUrl),
    videoId ? fetchText(watchUrl) : Promise.resolve(null)
  ]);

  const title = plain((oembed && oembed.title) || (html ? metaContent(html, 'og:title') || titleOf(html) : ''), TITLE_MAX);
  if (!title) return fail(u, 'youtube не отдал метаданные');

  let description = html ? plain(metaContent(html, 'og:description'), DESC_MAX) : '';
  if (!description && html) {
    const m = /"shortDescription"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(html);
    if (m) {
      try { description = plain(JSON.parse(`"${m[1]}"`), DESC_MAX); } catch (e) { /* битый escape — не критично */ }
    }
  }

  let duration = '';
  if (html) {
    const m = /"lengthSeconds"\s*:\s*"(\d+)"/.exec(html);
    if (m) duration = fmtDuration(m[1]);
  }

  const thumbnail = videoId
    ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
    : String((oembed && oembed.thumbnail_url) || '');

  return {
    ok: true,
    url: u.href,
    finalUrl: watchUrl,
    kind: videoId ? 'youtube' : 'youtube-playlist',
    host: publicHost(u.hostname),
    siteName: 'YouTube',
    title,
    description,
    author: plain(oembed && oembed.author_name, AUTHOR_MAX),
    thumbnail,
    duration,
    ts: Date.now()
  };
}

async function pagePreview(u) {
  const html = await fetchText(u.href);
  if (!html) return fail(u, 'страница не ответила');
  const title = plain(metaContent(html, 'og:title') || titleOf(html), TITLE_MAX);
  if (!title) return fail(u, 'на странице нет заголовка');
  const image = metaContent(html, 'og:image') || metaContent(html, 'twitter:image');
  return {
    ok: true,
    url: u.href,
    finalUrl: u.href,
    kind: 'page',
    host: publicHost(u.hostname),
    siteName: plain(metaContent(html, 'og:site_name'), 48) || publicHost(u.hostname),
    title,
    description: plain(metaContent(html, 'og:description') || metaContent(html, 'description'), DESC_MAX),
    author: '',
    thumbnail: image ? absoluteUrl(decodeEntities(image), u.href) : '',
    duration: '',
    ts: Date.now()
  };
}

async function build(u) {
  const host = publicHost(u.hostname);
  const videoId = youtube.youTubeVideoId(u.href);
  const parsed = youtube.parseYouTube(u.href);
  if (isYouTubeHost(host) && (videoId || (parsed && parsed.type === 'playlist'))) {
    stats.youtube++;
    return youtubePreview(u, videoId, parsed);
  }
  stats.pages++;
  return pagePreview(u);
}

function trim() {
  if (cache.size <= MAX_CACHE) return;
  const sorted = [...cache.entries()].sort((a, b) => a[1].ts - b[1].ts);
  const remove = cache.size - MAX_CACHE;
  for (let i = 0; i < remove; i++) cache.delete(sorted[i][0]);
}

/* --------------------------------------------------------------- публичное */
/**
 * Карточка ссылки. Никогда не бросает.
 * @returns {Promise<{ok:boolean,url:string,host:string,kind:string,title?:string,...}>}
 */
async function getPreview(rawUrl) {
  const u = cleanUrl(rawUrl);
  if (!u) {
    return { ok: false, url: String(rawUrl || '').slice(0, 300), host: '', kind: 'page', error: 'bad url', ts: Date.now() };
  }
  const key = u.href;
  stats.requests++;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < (hit.data.ok ? TTL_OK_MS : TTL_MISS_MS)) {
    stats.hits++;
    return { ...hit.data, stale: false };
  }
  if (inflight.has(key)) return inflight.get(key);

  const task = (async () => {
    let data;
    try {
      data = await build(u);
    } catch (e) {
      console.warn(`[LinkPreview] ${key}:`, e && e.message);
      data = fail(u, e && e.message);
    }
    if (!data.ok && hit && hit.data.ok) {
      console.warn(`[LinkPreview] ${host_(key)} не обновился — отдаю кэш`);
      return { ...hit.data, stale: true };
    }
    cache.set(key, { ts: Date.now(), data });
    trim();
    stats.served++;
    if (!data.ok) stats.failures++;
    else console.log(`[LinkPreview] ${data.kind} · ${data.host} · «${data.title.slice(0, 60)}»`);
    return { ...data, stale: false };
  })().finally(() => inflight.delete(key));

  inflight.set(key, task);
  return task;
}

function host_(href) {
  try { return publicHost(new URL(href).hostname); } catch (e) { return href; }
}

/** Прогрев: не блокирует, результат ляжет в кэш. */
function warm(rawUrl) {
  getPreview(rawUrl).catch(() => {});
}

function getStatus() {
  return { cached: cache.size, inflight: inflight.size, ...stats };
}

module.exports = { getPreview, warm, getStatus };