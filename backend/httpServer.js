/* ФАЙЛ: backend/httpServer.js — v10 (ETag/304 для js/css + хаб данных Twitch)
 *
 * ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v9:
 *  1. КЭШ. Было `no-store` для всего текста: 18 OBS-источников заново качали
 *     tmi.min.js, icons.js, WidgetCore.js при КАЖДОЙ перезагрузке.
 *     Стало `no-cache` + ETag: браузер ревалидирует и получает 304 без тела.
 *     Это главный транспортный фикс «тупняка» после авто-настройки и рефреша.
 *  2. НОВЫЕ ЭНДПОИНТЫ: /api/emotes и /api/twitch-user — данные тянет сервер
 *     один раз на всех (см. backend/emoteService.js).
 *  3. /api/ping дополнен состоянием хаба.
 *
 * СОХРАНЕНО: imgproxy с SSRF-защитой, запрет отдачи приватного ключа и его
 * бэкапа/tmp, разрешение путей через активный пак сцен, защита от выхода за ROOT.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const emoteService = require('./emoteService');

const ROOT = path.join(__dirname, '..');
const IMG_PROXY_TIMEOUT = 8000;
const IMG_MAX_HTML = 400 * 1024;
const IMG_MAX_BYTES = 12 * 1024 * 1024;

/* Приватные файлы никогда не отдаются по HTTP (в том числе через localtunnel).
   Бэкап и tmp импорта содержат те же токены, что и боевой ключ. */
const PRIVATE_BASENAMES = new Set([
  'external-sources.json',
  'external-sources.backup.json',
  'external-sources.json.tmp',
  'config.json',
  'config.backup.json',
  'config.json.tmp'
]);

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.avif': 'image/avif', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.woff': 'font/woff', '.woff2': 'font/woff2'
};

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

function isPrivatePath(pathname) {
  const norm = String(pathname || '').replace(/\\/g, '/').toLowerCase();
  const base = norm.split('/').pop();
  if (PRIVATE_BASENAMES.has(base)) return true;
  return /config\.corrupt-\d+\.json$/.test(base);
}

function isInsideRoot(root, target) {
  const r = path.resolve(root);
  const t = path.resolve(target);
  return t === r || t.startsWith(r + path.sep);
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h === '0.0.0.0' || h === '::1' || h === '[::1]') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h.endsWith('.local') || h.endsWith('.internal')) return true;
  return false;
}

function sendJson(res, code, obj, cacheControl = 'no-store') {
  try {
    const body = JSON.stringify(obj);
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'Content-Length': Buffer.byteLength(body),
      ...CORS
    });
    res.end(body);
  } catch (e) {
    console.error('[HTTP] sendJson упал:', e.message);
    try { res.writeHead(500, CORS); res.end('Serialize error'); } catch (e2) { /* сокет уже закрыт */ }
  }
}

/* ------------------------------------------------------------- imgproxy */

function remoteGet(urlStr, redirectsLeft) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { reject(new Error('bad url')); return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') { reject(new Error('bad protocol')); return; }
    if (isPrivateHost(u.hostname)) { reject(new Error('private host')); return; }

    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.get(u, { headers: { 'User-Agent': 'StreamLauncher/1.0 (+imgproxy)', 'Accept': 'image/*, text/html;q=0.9, */*;q=0.8' } }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) { reject(new Error('too many redirects')); return; }
        remoteGet(new URL(res.headers.location, u).href, redirectsLeft - 1).then(resolve, reject);
        return;
      }
      if (status !== 200) { res.resume(); reject(new Error('HTTP ' + status)); return; }
      resolve({ res, url: u });
    });
    req.on('error', reject);
    req.setTimeout(IMG_PROXY_TIMEOUT, () => req.destroy(new Error('timeout')));
  });
}

function readLimited(res, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    res.on('data', (c) => {
      total += c.length;
      if (total > limit) { res.destroy(); reject(new Error('too large')); return; }
      chunks.push(c);
    });
    res.on('end', () => resolve(Buffer.concat(chunks)));
    res.on('error', reject);
  });
}

function extractImageFromHtml(html, baseUrl) {
  const patterns = [
    /property=["']og:image["']\s+content=["']([^"']+)["']/i,
    /content=["']([^"']+)["']\s+property=["']og:image["']/i,
    /name=["']twitter:image["']\s+content=["']([^"']+)["']/i,
    /<img[^>]+src=["']([^"']+)["']/i
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) { try { return new URL(m[1], baseUrl).href; } catch (e) { /* некорректный URL */ } }
  }
  return null;
}

async function handleImgProxy(req, res) {
  let target;
  try {
    const q = new URL(req.url, 'http://localhost').searchParams.get('url');
    target = new URL(q);
  } catch (e) { sendJson(res, 400, { ok: false, error: 'bad url' }); return; }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') { sendJson(res, 400, { ok: false, error: 'bad protocol' }); return; }
  if (isPrivateHost(target.hostname)) { sendJson(res, 403, { ok: false, error: 'private host' }); return; }

  try {
    let { res: upstream, url } = await remoteGet(target.href, 3);
    let ctype = String(upstream.headers['content-type'] || '').toLowerCase();

    if (!ctype.startsWith('image/')) {
      const buf = await readLimited(upstream, IMG_MAX_HTML);
      const imgUrl = extractImageFromHtml(buf.toString('utf8'), url.href);
      if (!imgUrl) { sendJson(res, 404, { ok: false, error: 'no image on page' }); return; }
      const second = await remoteGet(imgUrl, 3);
      upstream = second.res;
      url = second.url;
      ctype = String(second.res.headers['content-type'] || '').toLowerCase();
      if (!ctype.startsWith('image/')) { upstream.resume(); sendJson(res, 404, { ok: false, error: 'not an image' }); return; }
    }

    const headers = { 'Content-Type': ctype, 'Cache-Control': 'public, max-age=86400', ...CORS };
    if (upstream.headers['content-length']) headers['Content-Length'] = upstream.headers['content-length'];
    res.writeHead(200, headers);

    let sent = 0;
    upstream.on('data', (c) => {
      sent += c.length;
      if (sent > IMG_MAX_BYTES) { upstream.destroy(); try { res.destroy(); } catch (e) { /* уже закрыт */ } }
    });
    upstream.on('error', () => { try { res.destroy(); } catch (e) { /* ignore */ } });
    upstream.pipe(res);
  } catch (e) {
    sendJson(res, 502, { ok: false, error: String((e && e.message) || e) });
  }
}

/* --------------------------------------------------------------- файлы */

function buildCandidates(pathname, resolvePackPath) {
  const list = [];
  const push = (p) => { if (p && !list.includes(p)) list.push(p); };
  const isRootPrefix = pathname.startsWith('/data/') || pathname.startsWith('/js/')
    || pathname.startsWith('/css/') || pathname.startsWith('/widgets/');

  if (isRootPrefix) {
    if (resolvePackPath) push(resolvePackPath(pathname));
    push(path.join(ROOT, pathname));
  } else {
    const widgetRel = '/widgets' + pathname;
    if (resolvePackPath) push(resolvePackPath(widgetRel));
    push(path.join(ROOT, widgetRel));
    if (resolvePackPath) push(resolvePackPath(pathname));
    push(path.join(ROOT, pathname));
  }
  return list;
}

function createHttpServer({ config, getDiagnostics, resolvePackPath }) {
  const cacheStats = { hits304: 0, served: 0, bytes: 0 };

  const server = http.createServer(async (req, res) => {
    try {
      const base = req.url.split('?')[0];

      /* ---------------------------- API ---------------------------- */
      if (base === '/api/config') {
        sendJson(res, 200, config.get());
        return;
      }

      if (base === '/api/ping') {
        const diag = getDiagnostics ? getDiagnostics() : { ok: true };
        sendJson(res, 200, { ...diag, emoteHub: emoteService.getStatus(), httpCache: { ...cacheStats } }, 'no-cache');
        return;
      }

      if (base === '/api/emotes') {
        let channel = '';
        try { channel = new URL(req.url, 'http://localhost').searchParams.get('channel') || ''; } catch (e) { /* ignore */ }
        if (!channel) { try { channel = (config.peek() || {}).twitchChannel || ''; } catch (e) { channel = ''; } }
        const result = await emoteService.getEmotes(channel);
        sendJson(res, result.ok ? 200 : 503, result, 'no-cache');
        return;
      }

      if (base === '/api/twitch-user') {
        let login = '';
        try { login = new URL(req.url, 'http://localhost').searchParams.get('login') || ''; } catch (e) { /* ignore */ }
        const result = await emoteService.getUser(login);
        sendJson(res, result.ok ? 200 : 503, result, 'no-cache');
        return;
      }

      if (base === '/api/imgproxy') { await handleImgProxy(req, res); return; }

      /* --------------------------- статика -------------------------- */
      let pathname;
      try { pathname = decodeURIComponent(base); }
      catch (e) { res.writeHead(400, CORS); res.end('Bad path'); return; }

      if (pathname.split('/').includes('..')) { res.writeHead(400, CORS); res.end('Bad path'); return; }

      if (isPrivatePath(pathname)) {
        console.warn('[HTTP] Заблокирована попытка получить приватный файл:', pathname);
        res.writeHead(404, { 'Cache-Control': 'no-store', ...CORS });
        res.end('File not found');
        return;
      }

      if (pathname === '/') pathname = '/frame/index.html';

      for (const candidate of buildCandidates(pathname, resolvePackPath)) {
        const resolved = path.resolve(candidate);
        if (!isInsideRoot(ROOT, resolved)) continue;
        if (isPrivatePath(resolved)) continue;

        let stat;
        try { stat = await fsp.stat(resolved); } catch (e) { continue; }
        if (!stat.isFile()) continue;

        const ext = path.extname(resolved).toLowerCase();
        const etag = `"${stat.mtimeMs.toString(36)}-${stat.size.toString(36)}"`;
        const headers = {
          'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
          // no-cache = «всегда ревалидируй», но тело можно не качать: сервер ответит 304.
          'Cache-Control': 'no-cache',
          'ETag': etag,
          'Last-Modified': stat.mtime.toUTCString(),
          ...CORS
        };

        if (req.headers['if-none-match'] === etag) {
          cacheStats.hits304++;
          res.writeHead(304, headers);
          res.end();
          return;
        }

        try {
          const content = await fsp.readFile(resolved);
          cacheStats.served++;
          cacheStats.bytes += content.length;
          res.writeHead(200, { ...headers, 'Content-Length': content.length });
          res.end(content);
        } catch (e) {
          console.error('[HTTP] Ошибка чтения файла:', resolved, e.message);
          res.writeHead(500, CORS);
          res.end('Read error');
        }
        return;
      }

      res.writeHead(404, CORS);
      res.end('File not found');
    } catch (e) {
      console.error('[HTTP] Необработанная ошибка:', e);
      try { res.writeHead(500, CORS); res.end('Server error'); } catch (e2) { /* сокет закрыт */ }
    }
  });

  // Прогрев смайлов: первый кадр чата в OBS уже будет с 7TV/BTTV/FFZ.
  try {
    const conf = config.peek ? config.peek() : config.get();
    if (conf && conf.twitchChannel) emoteService.warm(conf.twitchChannel);
  } catch (e) {
    console.warn('[HTTP] Прогрев смайлов пропущен:', e.message);
  }

  return server;
}

module.exports = { createHttpServer };