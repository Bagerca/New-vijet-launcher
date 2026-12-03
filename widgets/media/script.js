/* ФАЙЛ: widgets/media/script.js — v7 (Фаза C: локальный парсер ссылок удалён)
 *
 * youTubeId была четвёртой копией разбора ссылки. Теперь импорт из
 * data/youtube.js — единый источник для плеера и медиа.
 * Используется youTubeVideoId: карточке нужен ID видео даже если в ссылке есть ?list=.
 *
 * Сохранено из v6: !media работает независимо от TMI-лидерства, поиск по ID,
 * названию и ссылке, телеметрия последней команды для дашборда.
 */
import { WidgetCore } from '../shared/WidgetCore.js';
import { MediaLibrary } from './media-db.js';
import { youTubeVideoId as youTubeId } from '../../data/youtube.js';
import { icons } from '../../js/utils/icons.js';

const PARAMS = new URLSearchParams(window.location.search);
const IS_PREVIEW = PARAMS.get('preview') === '1';
const DEBUG = PARAMS.get('debug') === '1';
const SOURCE = IS_PREVIEW ? 'preview' : 'obs';
const HEARTBEAT_MS = 4000;
const OEMBED_TIMEOUT = 6000;
const DEFAULTS = { isActive: false, libId: '', ytLink: '', autoColor: true, accentColor: '#ff4d85', badgeText: '' };

function isTrue(v) { return v === true || String(v) === 'true'; }

function normalizeHex(value, fallback) {
  let h = String(value || '').trim();
  if (!h) return fallback;
  if (!h.startsWith('#')) h = '#' + h;
  if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/i.test(h) ? h : fallback;
}

function resolveAsset(path) {
  const s = String(path || '').trim();
  if (!s) return '';
  if (/^(https?:|data:|blob:)/i.test(s)) return s;
  const clean = s.replace(/^\/+/, '');
  try { return new URL('../../' + clean, document.baseURI).href; }
  catch (e) { return '../../' + clean; }
}

function buildLibrary(custom) {
  const map = { ...MediaLibrary };
  (Array.isArray(custom) ? custom : []).forEach(c => {
    const id = String(c && c.id || '').toLowerCase();
    if (!id || MediaLibrary[id]) return;
    map[id] = {
      title: String(c.title || id), cover: String(c.cover || ''),
      themeColor: normalizeHex(c.themeColor, '#ff4d85'),
      type: c.type === 'series' ? 'series' : 'game',
      meta: Array.isArray(c.meta) ? c.meta.slice(0, 3).map(String) : []
    };
  });
  return map;
}

function normalize(raw) {
  const c = { ...DEFAULTS, ...(raw || {}) };
  return {
    isActive: c.isActive === undefined ? DEFAULTS.isActive : isTrue(c.isActive),
    libId: String(c.libId || '').trim().toLowerCase(),
    ytLink: String(c.ytLink || '').trim(),
    autoColor: c.autoColor === undefined ? true : isTrue(c.autoColor),
    accentColor: normalizeHex(c.accentColor, DEFAULTS.accentColor),
    badgeText: String(c.badgeText || '').trim().slice(0, 40)
  };
}

const Dbg = {
  el: null,
  init() { if (!DEBUG) return; this.el = document.createElement('div'); this.el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:8px 12px;border-radius:10px;background:rgba(6,7,10,.92);border:1px solid #ff4d85;color:#ff4d85;font:700 12px/1.5 monospace;pointer-events:none;max-width:640px;'; document.body.appendChild(this.el); this.set('загрузка…'); },
  set(t) { if (this.el) this.el.textContent = `MEDIA ${SOURCE} · ${t}`; }
};

const AppMedia = {
  container: document.getElementById('media-info-container'),
  posterBreakout: document.querySelector('.mi-poster-breakout'),
  coverEl: document.getElementById('mi-cover'),
  noMediaEl: document.getElementById('mi-no-media'),
  noIconSlot: document.getElementById('mi-no-icon-slot'),
  ytPlayEl: document.getElementById('mi-yt-play'),
  typeBadgeEl: document.getElementById('mi-type-badge'),
  titleWrapper: document.getElementById('mi-title-wrapper'),
  titleEl: document.getElementById('mi-title'),
  metaRowEl: document.getElementById('mi-meta-row'),
  config: normalize({}), library: buildLibrary([]), current: null,
  lastCommand: null,
  seenCmd: new Set(),
  _sig: null, _token: 0, _marqueeTimer: null, _lastReport: 0, _reportTimer: null,

  init() {
    try {
      if (this.ytPlayEl) this.ytPlayEl.innerHTML = icons.play();
      if (this.noIconSlot) this.noIconSlot.innerHTML = icons.noSignal();
      window.addEventListener('resize', () => { clearTimeout(this._marqueeTimer); this._marqueeTimer = setTimeout(() => this.checkMarquee(), 200); });
      console.log(`[Media] v7 запущен (${SOURCE}): единый парсер ссылок + поиск по названию`);
    } catch (e) { console.error('[Media] init:', e); }
  },

  applyConfig(raw) {
    if (!this.container) return;
    this.config = normalize(raw);
    this.library = buildLibrary(raw && raw.custom);
    if (!this.config.isActive) { this.hide(); this.current = null; this._sig = null; this._token++; this.report(); this.debug(); return; }
    const sig = JSON.stringify([this.config.libId, this.config.ytLink, this.config.autoColor, this.config.accentColor, this.config.badgeText, Object.keys(this.library).length]);
    if (sig !== this._sig) { this._sig = sig; this.set(); }
    else { this.container.classList.remove('hidden'); this.report(); }
    this.debug();
  },

  async set() {
    const token = ++this._token;
    if (!this.container) { this.hide(); return; }
    let data = null, kind = 'none', libId = '', ytId = '';
    const vid = youTubeId(this.config.ytLink);
    if (vid) {
      ytId = vid; kind = 'youtube';
      const yt = await this.fetchFromYouTube(vid);
      if (token !== this._token) return;
      data = yt || { title: 'YouTube Video', cover: 'generated', themeColor: '#FF0000', type: 'youtube', meta: ['Видео загружается…'] };
    } else if (this.config.libId) {
      libId = this.config.libId;
      const entry = this.library[libId];
      if (entry) { kind = entry.type === 'series' ? 'series' : 'game'; data = entry; }
      else { kind = 'game'; data = { title: libId.toUpperCase(), cover: 'generated', themeColor: '#ff007f', type: 'game', meta: ['Нет в библиотеке'] }; }
    }
    if (token !== this._token) return;
    if (!data) { this.hide(); this.current = null; this.report(); this.debug(); return; }
    const applied = this.render(data);
    this.current = { kind, libId, ytId, title: String(data.title || ''), meta: Array.isArray(data.meta) ? data.meta.filter(Boolean).join(' · ') : '', badge: applied.badge, color: applied.color };
    this.container.classList.remove('hidden');
    this.container.classList.remove('pop-anim'); void this.container.offsetWidth; this.container.classList.add('pop-anim');
    clearTimeout(this._marqueeTimer); this._marqueeTimer = setTimeout(() => this.checkMarquee(), 100);
    this.report(); this.debug();
  },

  checkMarquee() {
    if (!this.titleEl || !this.titleWrapper) return;
    if (this.titleEl.scrollWidth > this.titleWrapper.clientWidth + 5) this.titleEl.classList.add('marquee-active');
    else this.titleEl.classList.remove('marquee-active');
  },

  async fetchFromYouTube(videoId) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, OEMBED_TIMEOUT) : null;
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`, ctrl ? { signal: ctrl.signal } : {});
      if (res.ok) { const d = await res.json(); return { title: d.title, cover: d.thumbnail_url, themeColor: '#FF0000', type: 'youtube', meta: [d.author_name] }; }
    } catch (e) { console.warn('[Media] oEmbed недоступен:', e && e.message); }
    finally { if (timer) clearTimeout(timer); }
    return null;
  },

  generateGradientPlaceholder(title) {
    const text = String(title || '??');
    let hash = 0; for (let i = 0; i < text.length; i++) hash = text.charCodeAt(i) + ((hash << 5) - hash);
    const h1 = Math.abs(hash % 360), h2 = (h1 + 40) % 360;
    this.posterBreakout.style.background = `linear-gradient(135deg, hsl(${h1}, 80%, 50%), hsl(${h2}, 80%, 40%))`;
    let initials = text.substring(0, 2).toUpperCase();
    const w = text.split(' ').filter(Boolean); if (w.length > 1) initials = (w[0][0] + w[1][0]).toUpperCase();
    this.noMediaEl.innerHTML = `<div class="mi-generated-initials">${initials}</div>`;
    this.noMediaEl.style.display = 'flex'; this.noMediaEl.style.background = 'transparent';
  },

  render(data) {
    const color = this.config.autoColor ? (data.themeColor || '#ff007f') : normalizeHex(this.config.accentColor, data.themeColor || '#ff007f');
    this.container.style.setProperty('--media-color', color);
    this.container.style.setProperty('--media-glow', `${color}33`);
    const autoBadge = data.type === 'youtube' ? 'РЕАКЦИЯ НА ВИДЕО' : (data.type === 'series' ? 'СЕЙЧАС СМОТРИМ' : 'СЕЙЧАС ИГРАЕМ');
    const badge = this.config.badgeText || autoBadge;
    if (data.type === 'youtube') { this.container.classList.add('is-youtube'); this.ytPlayEl.style.display = (data.cover && data.cover !== 'generated') ? 'flex' : 'none'; }
    else { this.container.classList.remove('is-youtube'); this.ytPlayEl.style.display = 'none'; }
    this.typeBadgeEl.innerText = badge;
    this.titleEl.innerText = data.title || 'Неизвестно';
    this.titleEl.classList.remove('marquee-active');
    this.posterBreakout.style.background = '';
    if (data.cover === 'generated') { this.coverEl.src = ''; this.coverEl.classList.add('hidden'); this.generateGradientPlaceholder(data.title); }
    else if (data.cover && String(data.cover).trim() !== '') {
      const url = resolveAsset(data.cover);
      this.coverEl.onerror = () => { this.coverEl.classList.add('hidden'); this.generateGradientPlaceholder(data.title); };
      this.coverEl.src = url; this.coverEl.classList.remove('hidden'); this.noMediaEl.style.display = 'none';
    } else {
      this.coverEl.src = ''; this.coverEl.classList.add('hidden');
      this.noMediaEl.innerHTML = `<div id="mi-no-icon-slot">${icons.noSignal()}</div><div class="mi-no-text">NO SIGNAL</div>`;
      this.noMediaEl.style.display = 'flex'; this.noMediaEl.style.background = 'linear-gradient(135deg, #1a1a24, #0a0a0f)';
    }
    this.metaRowEl.innerHTML = '';
    if (Array.isArray(data.meta)) data.meta.forEach(t => { if (t) { const s = document.createElement('span'); s.className = 'mi-meta-item'; s.innerText = t; this.metaRowEl.appendChild(s); } });
    return { color, badge };
  },

  hide() { if (this.container) this.container.classList.add('hidden'); },

  report(force) {
    const now = Date.now();
    if (!force && now - this._lastReport < 300) { if (this._reportTimer) return; this._reportTimer = setTimeout(() => { this._reportTimer = null; this.report(true); }, 320); return; }
    this._lastReport = now;
    const cur = this.current;
    WidgetCore.sendAction('MEDIA_STATE', {
      source: SOURCE, active: this.config.isActive, kind: cur ? cur.kind : 'none',
      libId: cur ? cur.libId : (this.config.libId || ''), ytId: cur ? cur.ytId : '',
      title: cur ? cur.title : '', meta: cur ? cur.meta : '', badge: cur ? cur.badge : '', color: cur ? cur.color : '',
      lastCommand: this.lastCommand,
      master: WidgetCore.isMaster, ts: now
    });
    this.debug();
  },

  debug() { if (!DEBUG) return; const cur = this.current; Dbg.set(`active=${this.config.isActive} kind=${cur ? cur.kind : '—'} lib=${this.config.libId || '—'} yt=${cur && cur.ytId ? cur.ytId : '—'} master=${WidgetCore.isMaster} writer=${WidgetCore.canWriteConfig('media')}`); },

  handleAction(action) { if (action === 'MEDIA_REQUEST_STATE') this.report(true); },

  /** Поиск цели команды: ссылка YouTube → ID → точное название (регистр не важен). */
  resolveTarget(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const vid = youTubeId(s);
    if (vid) return { patch: { ytLink: s, isActive: true }, label: `YouTube · ${vid}` };
    const id = s.toLowerCase();
    if (this.library[id]) return { patch: { libId: id, ytLink: '', isActive: true }, label: this.library[id].title };
    const hit = Object.entries(this.library).find(([, e]) => String(e.title || '').toLowerCase() === id);
    if (hit) return { patch: { libId: hit[0], ytLink: '', isActive: true }, label: hit[1].title };
    return null;
  },

  handleChat(cmd, args, tags, message, meta) {
    if (cmd !== '!media') return;
    // Дедуп: команда приходит и по локальному TMI, и по шине (bus/WS) — обрабатываем один раз.
    const cmdId = (meta && meta.cmdId) || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (this.seenCmd.has(cmdId)) return;
    this.seenCmd.add(cmdId);
    if (this.seenCmd.size > 200) this.seenCmd.clear();
    // Пишет конфиг ровно один экземпляр: OBS-инстанс, либо превью без OBS-инстанса.
    if (!WidgetCore.canWriteConfig('media')) return;
    const user = (meta && meta.user) || (tags && (tags['display-name'] || tags.username)) || 'модератор';
    const raw = (args || []).join(' ').trim();
    const arg = (args[0] || '').toLowerCase();
    const conf = { ...(WidgetCore.globalConfig?.widgets?.media || {}) };
    let patch = null, ok = true, result = '', reason = '';
    if (!arg || arg === 'toggle') {
      const cur = conf.isActive === undefined ? false : isTrue(conf.isActive);
      patch = { isActive: !cur };
      result = !cur ? 'карточка показана' : 'карточка скрыта';
    } else if (arg === 'on' || arg === 'show') {
      patch = { isActive: true }; result = 'карточка показана';
    } else if (arg === 'off' || arg === 'hide') {
      patch = { isActive: false }; result = 'карточка скрыта';
    } else {
      const hit = this.resolveTarget(raw);
      if (hit) { patch = hit.patch; result = `на экране: ${hit.label}`; }
      else { ok = false; reason = `«${raw}» не найдено. Нужен ID (cs2), название из библиотеки или ссылка YouTube.`; }
    }
    this.lastCommand = { text: '!media' + (raw ? ' ' + raw : ''), ok, result, reason, user, ts: Date.now() };
    if (patch) {
      WidgetCore.updateWidgetConfig('media', patch);
      console.log(`[Media:${SOURCE}] !media от ${user} применена:`, patch);
    } else {
      console.warn(`[Media:${SOURCE}] !media от ${user}: ${reason}`);
    }
    this.report(true);
  }
};

Dbg.init();
window.addEventListener('error', (e) => { console.error('[Media] ошибка:', e.message); Dbg.set('ОШИБКА: ' + e.message); });

if (!AppMedia.container) { console.error('[Media] нет #media-info-container'); Dbg.set('НЕТ КОНТЕЙНЕРА'); }
else {
  AppMedia.init();
  WidgetCore.init({
    widgetId: 'media', source: SOURCE,
    onConfigUpdate: (config) => { if (config?.widgets?.media) AppMedia.applyConfig(config.widgets.media); },
    onSocketOpen: () => AppMedia.report(true),
    onWidgetAction: (action) => AppMedia.handleAction(action),
    onTwitchCommand: (cmd, args, tags, message, meta) => AppMedia.handleChat(cmd, args, tags, message, meta)
  });
  setInterval(() => AppMedia.report(true), HEARTBEAT_MS);
  setTimeout(() => AppMedia.report(true), 600);
}