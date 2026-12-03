/* ФАЙЛ: widgets/shared/twitchHub.js — v1
 * КЛИЕНТ ОБЩЕГО ХАБА TWITCH. Единственная точка получения профиля канала из виджетов.
 *
 * ЗАЧЕМ:
 *   Раньше AvatarManager, goal, uptime и shoutout независимо ходили в api.ivr.fi:
 *   на один канал — 4+ параллельных опроса с разными интервалами, плюс по запросу
 *   на каждого зрителя из каждой страницы. Теперь профиль тянет сервер один раз
 *   (backend/emoteService.js → /api/twitch-user), а виджеты берут готовое.
 *
 * ГАРАНТИИ:
 *   • single-flight: параллельные запросы одного логина ждут один промис;
 *   • RAM-кэш 25 с — все виджеты одной страницы делят результат;
 *   • негативный кэш 60 с — несуществующий ник не долбит API;
 *   • откат на прямой ivr.fi, если хаб недоступен (file://, старый сервер, офлайн),
 *     с cooldown 30 с, чтобы не опрашивать мёртвый сервер каждый раз;
 *   • stale-while-error: при сбое сети отдаём прошлый профиль, а не null.
 *
 * Нормализованный профиль:
 *   { login, id, displayName, logo, followers, chatColor, live, streamCreatedAt, game }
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

const CACHE_TTL_MS = 25000;
const MISS_TTL_MS = 60000;
const HTTP_TIMEOUT_MS = 8000;
const HUB_COOLDOWN_MS = 30000;
const MAX_CACHED = 200;

const cache = new Map();      // login → { ts, user|null }
const inflight = new Map();   // login → Promise
let hubDownUntil = 0;
let hubWarned = false;

const stats = { hub: 0, direct: 0, hits: 0, misses: 0, errors: 0 };

function cleanLogin(raw) {
  const s = String(raw ?? '').trim().replace(/^@+/, '').split(/[\s,/]+/)[0].toLowerCase();
  return /^[a-z0-9_]{2,28}$/.test(s) ? s : null;
}

/** fetch JSON с таймаутом. Никогда не бросает: null при любой ошибке. */
async function fetchJson(url) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) { /* ignore */ } }, HTTP_TIMEOUT_MS) : null;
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

/** Профиль из серверного хаба (backend/emoteService уже нормализовал поля). */
function fromHub(user) {
  if (!user || typeof user !== 'object') return null;
  const login = cleanLogin(user.login);
  if (!login) return null;
  return {
    login,
    id: user.id ? String(user.id) : null,
    displayName: String(user.displayName || user.login || login),
    logo: user.logo ? String(user.logo) : null,
    followers: Number.isFinite(Number(user.followers)) ? Math.max(0, Number(user.followers)) : null,
    chatColor: user.chatColor ? String(user.chatColor) : null,
    live: Boolean(user.live),
    streamCreatedAt: user.streamCreatedAt ? String(user.streamCreatedAt) : null,
    game: user.game ? String(user.game) : null
  };
}

/** Профиль из прямого ответа api.ivr.fi (массив сырых объектов Twitch). */
function fromIvr(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const login = cleanLogin(raw.login);
  if (!login) return null;
  const stream = raw.stream && typeof raw.stream === 'object' ? raw.stream : null;
  const broadcast = raw.lastBroadcast && typeof raw.lastBroadcast === 'object' ? raw.lastBroadcast : null;
  const game = broadcast && broadcast.game && typeof broadcast.game === 'object' ? broadcast.game : null;
  return {
    login,
    id: raw.id ? String(raw.id) : null,
    displayName: String(raw.displayName || raw.login || login),
    logo: raw.logo ? String(raw.logo) : null,
    followers: Number.isFinite(Number(raw.followers)) ? Math.max(0, Number(raw.followers)) : null,
    chatColor: raw.chatColor ? String(raw.chatColor) : null,
    live: Boolean(stream && stream.createdAt),
    streamCreatedAt: stream && stream.createdAt ? String(stream.createdAt) : null,
    game: game && game.displayName ? String(game.displayName) : null
  };
}

function trimCache() {
  if (cache.size <= MAX_CACHED) return;
  const sorted = [...cache.entries()].sort((a, b) => a[1].ts - b[1].ts);
  const remove = cache.size - MAX_CACHED;
  for (let i = 0; i < remove; i++) cache.delete(sorted[i][0]);
}

function markHubDown(reason) {
  hubDownUntil = Date.now() + HUB_COOLDOWN_MS;
  if (!hubWarned) {
    hubWarned = true;
    console.warn(`[TwitchHub] Серверный хаб недоступен (${reason}) — перехожу на прямой api.ivr.fi на ${Math.round(HUB_COOLDOWN_MS / 1000)} с`);
  }
}

/** Один поход в сеть: сначала хаб, при его недоступности — прямой провайдер. */
async function resolve(login) {
  if (!IS_LOCAL_FILE && Date.now() > hubDownUntil) {
    stats.hub++;
    const data = await fetchJson(`${HUB_BASE}/api/twitch-user?login=${encodeURIComponent(login)}`);
    if (data && data.ok && data.user) {
      const user = fromHub(data.user);
      if (user) {
        if (!hubWarned) console.log(`[TwitchHub] ${login} ← серверный хаб${data.stale ? ' (кэш)' : ''}`);
        hubWarned = false;
        return user;
      }
    }
    if (data && data.ok === false) {
      // Хаб жив, но upstream не ответил. Прямой запрос тоже, скорее всего, не поможет,
      // но стоит одной попытки — и не считаем это падением хаба.
      stats.direct++;
      const ivr = await fetchJson(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`);
      const user = fromIvr(Array.isArray(ivr) && ivr[0] ? ivr[0] : null);
      if (user) return user;
      return null;
    }
    markHubDown('нет ответа /api/twitch-user');
  }

  stats.direct++;
  const ivr = await fetchJson(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`);
  return fromIvr(Array.isArray(ivr) && ivr[0] ? ivr[0] : null);
}

export const TwitchHub = {
  /**
   * Профиль канала. Никогда не бросает.
   * @param {string} rawLogin
   * @param {object} opts { maxAge: number } — допустимый возраст кэша в мс
   * @returns {Promise<object|null>}
   */
  async getUser(rawLogin, opts = {}) {
    const login = cleanLogin(rawLogin);
    if (!login) return null;

    const maxAge = Number.isFinite(Number(opts.maxAge)) ? Math.max(0, Number(opts.maxAge)) : CACHE_TTL_MS;
    const entry = cache.get(login);
    if (entry) {
      const ttl = entry.user ? maxAge : MISS_TTL_MS;
      if (Date.now() - entry.ts < ttl) {
        stats.hits++;
        return entry.user;
      }
    }

    if (inflight.has(login)) return inflight.get(login);

    const task = (async () => {
      try {
        const user = await resolve(login);
        if (user) {
          cache.set(login, { ts: Date.now(), user });
          trimCache();
          return user;
        }
        stats.misses++;
        cache.set(login, { ts: Date.now(), user: null });
        trimCache();
        // Сбой сети, а не «ника нет»: отдаём прошлое значение, если оно было.
        return entry && entry.user ? entry.user : null;
      } catch (e) {
        stats.errors++;
        console.warn(`[TwitchHub] ${login}:`, e && e.message);
        return entry && entry.user ? entry.user : null;
      } finally {
        inflight.delete(login);
      }
    })();

    inflight.set(login, task);
    return task;
  },

  /** Синхронный доступ к уже загруженному профилю — для мгновенной первой отрисовки. */
  cached(rawLogin) {
    const login = cleanLogin(rawLogin);
    if (!login) return null;
    const entry = cache.get(login);
    return entry ? entry.user : null;
  },

  /** Прогрев: не блокирует, результат ляжет в кэш. */
  warm(rawLogin) {
    this.getUser(rawLogin).catch(() => {});
  },

  status() {
    return {
      base: HUB_BASE,
      localFile: IS_LOCAL_FILE,
      hubAvailable: Date.now() > hubDownUntil,
      cached: cache.size,
      inflight: inflight.size,
      ...stats
    };
  }
};