/* ФАЙЛ: backend/emoteService.js — v1
 * ЕДИНЫЙ СЕРВЕРНЫЙ ХАБ ДАННЫХ TWITCH: смайлы + профиль канала.
 *
 * ЗАЧЕМ:
 *   Раньше каждая из 18 OBS-страниц сама ходила в 7TV/BTTV/FFZ (6 запросов)
 *   и в api.ivr.fi. На холодном старте это ~108 обращений залпом плюс
 *   независимый polling из goal / uptime / shoutout / аватарок.
 *   Теперь данные тянет ОДИН сервер, а клиенты берут готовое по HTTP.
 *
 * ГАРАНТИИ:
 *   • single-flight: параллельные запросы одного канала ждут один промис;
 *   • кэш со stale-while-revalidate: при сбое сети отдаём прошлые данные;
 *   • таймаут на каждый upstream, ошибка одного провайдера не ломает остальные;
 *   • модуль никогда не бросает наружу — всегда возвращает результат.
 */

const https = require('https');

const USER_TTL_MS = 30 * 1000;          // профиль/эфир — свежий, для uptime и goal
const EMOTE_TTL_MS = 6 * 3600 * 1000;   // смайлы меняются редко
const UPSTREAM_TIMEOUT_MS = 7000;
const MAX_USERS = 200;

const userCache = new Map();     // login → { ts, data }
const emoteCache = new Map();    // login → { ts, payload }
const userInflight = new Map();  // login → Promise
const emoteInflight = new Map(); // login → Promise

const stats = { userFetches: 0, emoteFetches: 0, upstreamErrors: 0, served: 0, hits: 0 };

function cleanLogin(raw) {
  return String(raw || '').replace(/[@#]/g, '').trim().toLowerCase();
}

/** GET JSON с таймаутом и редиректами. Никогда не бросает: null при любой ошибке. */
function fetchJson(url, redirectsLeft = 3) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch (e) { resolve(null); return; }
    if (u.protocol !== 'https:') { resolve(null); return; }

    const req = https.get(u, {
      headers: { 'User-Agent': 'StreamLauncher/1.0 (+emote-hub)', 'Accept': 'application/json' }
    }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) { resolve(null); return; }
        let next;
        try { next = new URL(res.headers.location, u).href; } catch (e) { resolve(null); return; }
        fetchJson(next, redirectsLeft - 1).then(resolve);
        return;
      }
      if (status !== 200) { res.resume(); resolve(null); return; }

      const chunks = [];
      let total = 0;
      res.on('data', (c) => {
        total += c.length;
        if (total > 4 * 1024 * 1024) { res.destroy(); resolve(null); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch (e) { resolve(null); }
      });
      res.on('error', () => resolve(null));
    });

    req.on('error', () => { stats.upstreamErrors++; resolve(null); });
    req.setTimeout(UPSTREAM_TIMEOUT_MS, () => { req.destroy(); stats.upstreamErrors++; resolve(null); });
  });
}

function trimUsers() {
  if (userCache.size <= MAX_USERS) return;
  const sorted = [...userCache.entries()].sort((a, b) => a[1].ts - b[1].ts);
  const remove = userCache.size - MAX_USERS;
  for (let i = 0; i < remove; i++) userCache.delete(sorted[i][0]);
}

/* ------------------------------------------------------------ профиль */

async function fetchUser(login) {
  stats.userFetches++;
  const data = await fetchJson(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`);
  const user = Array.isArray(data) && data[0] ? data[0] : null;
  if (!user) return null;
  return {
    login: user.login || login,
    id: user.id || null,
    displayName: user.displayName || user.login || login,
    logo: user.logo || null,
    followers: Number(user.followers) || 0,
    chatColor: user.chatColor || null,
    live: Boolean(user.stream && user.stream.createdAt),
    streamCreatedAt: (user.stream && user.stream.createdAt) || null,
    game: (user.lastBroadcast && user.lastBroadcast.game && user.lastBroadcast.game.displayName) || null
  };
}

/** Профиль канала. single-flight + кэш 30 с + отдача устаревшего при сбое. */
async function getUser(rawLogin) {
  const login = cleanLogin(rawLogin);
  if (!login) return { ok: false, error: 'login не задан' };

  const cached = userCache.get(login);
  if (cached && Date.now() - cached.ts < USER_TTL_MS) {
    stats.hits++;
    return { ok: true, login, ts: cached.ts, stale: false, user: cached.data };
  }

  if (userInflight.has(login)) return userInflight.get(login);

  const task = (async () => {
    try {
      const user = await fetchUser(login);
      if (user) {
        userCache.set(login, { ts: Date.now(), data: user });
        trimUsers();
        return { ok: true, login, ts: Date.now(), stale: false, user };
      }
      if (cached) {
        console.warn(`[EmoteHub] Профиль ${login} не обновился — отдаю кэш от ${new Date(cached.ts).toLocaleTimeString('ru-RU')}`);
        return { ok: true, login, ts: cached.ts, stale: true, user: cached.data };
      }
      return { ok: false, login, error: 'профиль недоступен' };
    } catch (e) {
      console.error('[EmoteHub] getUser упал:', e.message);
      return { ok: false, login, error: e.message };
    } finally {
      userInflight.delete(login);
    }
  })();

  userInflight.set(login, task);
  return task;
}

/* -------------------------------------------------------------- смайлы */

async function buildEmoteMap(login, twitchId) {
  const map = new Map();
  const sources = { '7tv-global': 0, '7tv-channel': 0, bttv: 0, ffz: 0 };

  const add = (name, url, bucket) => {
    if (!name || !url || map.has(name)) return;
    map.set(name, url);
    sources[bucket]++;
  };

  const jobs = [
    fetchJson('https://7tv.io/v3/emote-sets/global').then(d => {
      if (d && Array.isArray(d.emotes)) d.emotes.forEach(e => add(e.name, `https://cdn.7tv.app/emote/${e.id}/2x.webp`, '7tv-global'));
    }),
    fetchJson(`https://7tv.io/v3/users/twitch/${twitchId}`).then(d => {
      const list = d && d.emote_set && Array.isArray(d.emote_set.emotes) ? d.emote_set.emotes : [];
      list.forEach(e => add(e.name, `https://cdn.7tv.app/emote/${e.id}/2x.webp`, '7tv-channel'));
    }),
    fetchJson('https://api.betterttv.net/3/cached/emotes/global').then(d => {
      if (Array.isArray(d)) d.forEach(e => add(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`, 'bttv'));
    }),
    fetchJson(`https://api.betterttv.net/3/cached/users/twitch/${twitchId}`).then(d => {
      if (!d) return;
      (d.channelEmotes || []).forEach(e => add(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`, 'bttv'));
      (d.sharedEmotes || []).forEach(e => add(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`, 'bttv'));
    }),
    fetchJson('https://api.frankerfacez.com/v1/set/global').then(d => {
      if (d && d.sets) Object.values(d.sets).forEach(s => (s.emoticons || []).forEach(e => add(e.name, (e.urls && (e.urls['2'] || e.urls['1'])) || null, 'ffz')));
    }),
    fetchJson(`https://api.frankerfacez.com/v1/room/id/${twitchId}`).then(d => {
      if (d && d.sets) Object.values(d.sets).forEach(s => (s.emoticons || []).forEach(e => add(e.name, (e.urls && (e.urls['2'] || e.urls['1'])) || null, 'ffz')));
    })
  ];

  await Promise.allSettled(jobs);
  return { map, sources };
}

/**
 * Смайлы канала. Один поход в сеть на всех клиентов.
 * @returns {Promise<{ok:boolean, channel:string, count:number, ts:number, emotes:Array, sources:object}>}
 */
async function getEmotes(rawLogin) {
  const login = cleanLogin(rawLogin);
  if (!login) return { ok: false, error: 'channel не задан', emotes: [] };

  const cached = emoteCache.get(login);
  if (cached && Date.now() - cached.ts < EMOTE_TTL_MS) {
    stats.hits++;
    stats.served++;
    return { ...cached.payload, stale: false };
  }

  if (emoteInflight.has(login)) return emoteInflight.get(login);

  const task = (async () => {
    const t0 = Date.now();
    try {
      const profile = await getUser(login);
      const twitchId = profile.ok && profile.user ? profile.user.id : null;
      if (!twitchId) {
        if (cached) return { ...cached.payload, stale: true };
        return { ok: false, channel: login, error: 'не получен twitchId', emotes: [], count: 0 };
      }

      stats.emoteFetches++;
      const { map, sources } = await buildEmoteMap(login, twitchId);

      if (map.size === 0) {
        if (cached) {
          console.warn(`[EmoteHub] Смайлы ${login} не обновились — отдаю кэш (${cached.payload.count})`);
          return { ...cached.payload, stale: true };
        }
        return { ok: false, channel: login, twitchId, error: 'провайдеры не ответили', emotes: [], count: 0, sources };
      }

      const payload = {
        ok: true,
        channel: login,
        twitchId,
        ts: Date.now(),
        count: map.size,
        sources,
        emotes: Array.from(map.entries())
      };
      emoteCache.set(login, { ts: Date.now(), payload });
      stats.served++;
      console.log(`[EmoteHub] Смайлы #${login}: ${map.size} шт за ${Date.now() - t0}мс (7TV ${sources['7tv-global']}+${sources['7tv-channel']}, BTTV ${sources.bttv}, FFZ ${sources.ffz})`);
      return { ...payload, stale: false };
    } catch (e) {
      console.error('[EmoteHub] getEmotes упал:', e.message);
      if (cached) return { ...cached.payload, stale: true };
      return { ok: false, channel: login, error: e.message, emotes: [], count: 0 };
    } finally {
      emoteInflight.delete(login);
    }
  })();

  emoteInflight.set(login, task);
  return task;
}

/** Прогрев при старте сервера — чтобы первый кадр чата уже был со смайлами. */
function warm(rawLogin) {
  const login = cleanLogin(rawLogin);
  if (!login) return;
  getEmotes(login).catch(e => console.warn('[EmoteHub] Прогрев не удался:', e.message));
}

function getStatus() {
  return {
    users: userCache.size,
    channels: [...emoteCache.keys()],
    inflight: emoteInflight.size + userInflight.size,
    ...stats
  };
}

module.exports = { getEmotes, getUser, warm, getStatus };