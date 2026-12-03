/* ФАЙЛ: widgets/shared/AvatarManager.js — v2
 * АВАТАРКИ TWITCH через общий хаб (TwitchHub) + LRU-кэш в RAM и localStorage.
 *
 * Что изменилось против v1:
 *  • профиль берётся из TwitchHub: один запрос на логин на всю страницу,
 *    серверный хаб уже сходил в Twitch за всех виджетов;
 *  • внешний ui-avatars.com убран — фолбэк рисуется локальным SVG с инициалами
 *    (работает офлайн, не зависит от третьего сервиса);
 *  • дисковый кэш пишется только при реальных изменениях (было: таймер на каждый get);
 *  • TTL записи 24 ч — логотипы обновляются, но не дёргают сеть на каждое сообщение.
 *
 * Публичный API сохранён: AvatarManager.get(username, fallbackColor) → Promise<string>.
 */

import { TwitchHub } from './twitchHub.js';

const AVATAR_TTL_MS = 24 * 3600 * 1000;
const SAVE_DEBOUNCE_MS = 5000;

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function initialsOf(name) {
  const words = String(name || '?').split(/[\s_]+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return String(name || '?').replace(/[^a-zA-Zа-яА-Я0-9]/g, '').substring(0, 2).toUpperCase() || '?';
}

function normalizeHex(value, fallback) {
  let h = String(value ?? '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h : fallback;
}

/** Локальный фолбэк-аватар: градиент из цвета зрителя + инициалы. Без внешних сервисов. */
function localAvatar(name, color) {
  const initials = esc(initialsOf(name));
  const c = normalizeHex(color, '#FF4477');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'>`
    + `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>`
    + `<stop offset='0' stop-color='${c}'/><stop offset='1' stop-color='#1a1a1e'/>`
    + `</linearGradient></defs>`
    + `<rect width='96' height='96' fill='url(#g)'/>`
    + `<text x='48' y='62' font-family='Montserrat,Segoe UI,Arial,sans-serif' font-size='38' font-weight='900' fill='#ffffff' text-anchor='middle'>${initials}</text>`
    + `</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export const AvatarManager = {
  CACHE_KEY: 'uso_avatars_lru',
  MAX_CACHED_USERS: 150,
  ramCache: {},
  saveTimeout: null,
  _dirty: false,

  init() {
    try {
      const saved = localStorage.getItem(this.CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) this.ramCache = parsed;
      }
    } catch (e) {
      console.warn('[AvatarManager] Кэш повреждён, начинаю с пустого:', e && e.message);
      this.ramCache = {};
    }
  },

  syncToDisk() {
    if (!this._dirty) return;
    const keys = Object.keys(this.ramCache);
    if (keys.length > this.MAX_CACHED_USERS) {
      keys.sort((a, b) => (this.ramCache[a].ts || 0) - (this.ramCache[b].ts || 0));
      const remove = keys.length - this.MAX_CACHED_USERS;
      for (let i = 0; i < remove; i++) delete this.ramCache[keys[i]];
    }
    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify(this.ramCache));
      this._dirty = false;
    } catch (e) {
      // Переполнение квоты: сбрасываем кэш, а не роняем виджет.
      console.warn('[AvatarManager] Кэш не сохранился, очищаю:', e && e.message);
      this.ramCache = {};
      this._dirty = false;
      try { localStorage.removeItem(this.CACHE_KEY); } catch (e2) { /* ignore */ }
    }
  },

  /**
   * URL аватарки зрителя. Никогда не бросает и всегда возвращает пригодный src.
   * @param {string} username
   * @param {string} fallbackColor — цвет ника Twitch, используется для фолбэка
   * @returns {Promise<string>}
   */
  async get(username, fallbackColor = '#FF4477') {
    const cleanName = String(username || '').trim().toLowerCase();
    if (!cleanName) return localAvatar('?', fallbackColor);

    const entry = this.ramCache[cleanName];
    if (entry && entry.value && Date.now() - (entry.ts || 0) < AVATAR_TTL_MS) {
      entry.ts = Date.now();
      return entry.value;
    }

    let url = null;
    try {
      const user = await TwitchHub.getUser(cleanName);
      if (user && user.logo) url = user.logo;
    } catch (e) {
      console.warn('[AvatarManager] Хаб не отдал профиль:', cleanName, e && e.message);
    }

    if (!url) url = localAvatar(cleanName, fallbackColor);
    this._saveToRam(cleanName, url);
    return url;
  },

  _saveToRam(key, value) {
    const prev = this.ramCache[key];
    if (prev && prev.value === value) {
      prev.ts = Date.now();
      return;
    }
    this.ramCache[key] = { value, ts: Date.now() };
    this._dirty = true;
    if (this.saveTimeout) clearTimeout(this.saveTimeout);
    this.saveTimeout = setTimeout(() => {
      this.saveTimeout = null;
      this.syncToDisk();
    }, SAVE_DEBOUNCE_MS);
  }
};

AvatarManager.init();