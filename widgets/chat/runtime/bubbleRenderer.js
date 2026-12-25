// ФАЙЛ: widgets/chat/runtime/bubbleRenderer.js
/* ФАЙЛ: widgets/chat/runtime/bubbleRenderer.js — v5 (карточки ссылок в регионе вложений)
*
* НОВОЕ В v5:
*   parts.media — единый РЕГИОН ВЛОЖЕНИЙ: галерея фото + карточки ссылок.
*   Так сделано сознательно: все скины (встроенные и персональные) уже рисуют
*   ${parts.media}, поэтому карточки заработали у каждого скина без правки
*   его шаблона — и заработают у любого будущего.
*
*   Карточка ссылки: обложка, площадка, заголовок, описание, автор, длительность.
*   Метаданные приходят из общего хаба (widgets/shared/linkPreview.js), текст
*   пишется ТОЛЬКО через textContent — чужая разметка не исполняется никогда.
*   Обложка идёт через /api/imgproxy (обход хотлинка, единый кэш).
*
*   data-tone на бабле берётся из реестра скинов (light/dark) — карточка
*   красится под тон скина одним общим правилом, без правок скинов.
*
*   Нет данных / офлайн → запасной вид: площадка + адрес ссылки. Ссылка
*   не теряется никогда, даже когда превью не собралось.
*
* СОХРАНЕНО ИЗ v4: хуки аватаров, фото-проводка с фолбэками, акценты,
*   эффекты скинов и их очистка, fallback на дефолтный скелет.
*/
import { AvatarManager } from '../../shared/AvatarManager.js';
import { LinkPreview } from '../../shared/linkPreview.js';
import { icons } from '../../../js/utils/icons.js';
import { rgbString, shiftHue } from '../config.js';
import { getSkin, resolvePersonal, ensureSkinCss, DEFAULT_SKIN } from '../skins.js';
import { esc, BADGE_DEFS } from './messageSource.js';

const effectCleanups = new WeakMap();
const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');

const PROXY_BASE = (() => {
  try {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      return `${window.location.protocol}//${window.location.host}/api/imgproxy`;
    }
  } catch (e) {}
  return 'http://localhost:42069/api/imgproxy';
})();

const proxyUrl = (u) => `${PROXY_BASE}?url=${encodeURIComponent(u)}`;

/** Безопасные HTML-фрагменты для шаблонов (custom-скины собирают из них свою структуру). */
export function buildBubbleParts(meta) {
  const flagLabel = meta.kind === 'first' ? 'ПЕРВОЕ СООБЩЕНИЕ'
    : meta.kind === 'highlight' ? 'ВЫДЕЛЕННОЕ СООБЩЕНИЕ'
    : meta.kind === 'system' ? 'СИСТЕМА' : '';
  const flag = flagLabel
    ? `<div class="chat-flag"><span class="chat-flag-dot"></span><span class="chat-flag-text">${flagLabel}</span></div>`
    : '';
  const reply = meta.reply ? `
<div class="chat-reply" style="--reply-color:${esc(meta.reply.color)};--reply-rgb:${rgbString(meta.reply.color)}">
<span class="chat-reply-bar"></span><span class="chat-reply-avatar"></span>
<span class="chat-reply-name"></span><span class="chat-reply-text"></span>
</div>` : '';
  const badges = BADGE_DEFS
    .filter(b => meta.badges && meta.badges[b.key])
    .map(b => `<span class="chat-badge" data-b="${b.id}" title="${b.title}">${b.label}</span>`)
    .join('');

  const images = Array.isArray(meta.images) ? meta.images : [];
  const links = Array.isArray(meta.links) ? meta.links : [];

  const gallery = images.length ? `
<div class="chat-gallery">${images.map((im, i) => `
<figure class="chat-img-box" data-state="loading" data-idx="${i}">
<img class="chat-img" alt="Фото из чата" decoding="async">
<span class="chat-img-skeleton"></span>
<span class="chat-img-fallback">
<span class="chat-img-fallback-ic">${ic('noSignal')}</span>
<span class="chat-img-fallback-text">Фото не загрузилось</span>
<span class="chat-img-fallback-host">${esc(im.host)}</span>
</span>
<span class="chat-img-host">${esc(im.host)}</span>
</figure>`).join('')}
</div>` : '';

  const linkCards = links.length ? `
<div class="chat-links">${links.map((lk, i) => `
<article class="chat-link" data-state="loading" data-idx="${i}" data-kind="${esc(lk.kind)}">
<span class="chat-link-skel" aria-hidden="true"></span>
<div class="chat-link-thumb">
<img class="chat-link-img" alt="" decoding="async">
<span class="chat-link-badge">${lk.kind === 'page' ? ic('globe') : ic('play')}</span>
<span class="chat-link-dur"></span>
</div>
<div class="chat-link-main">
<span class="chat-link-site"><i class="chat-link-dot"></i><span class="chat-link-host">${esc(lk.host)}</span></span>
<span class="chat-link-title"></span>
<span class="chat-link-desc"></span>
<span class="chat-link-by"></span>
</div>
</article>`).join('')}
</div>` : '';

  const media = (gallery || linkCards) ? `<div class="chat-media">${gallery}${linkCards}</div>` : '';
  return { flag, reply, badges, media };
}

/** Стандартный скелет бабла (используется и как fallback для сломанных custom-шаблонов). */
export function defaultBubbleTemplate(meta, parts) {
  const textBlock = meta.html
    ? `<div class="chat-text"><span class="chat-text-inner">${meta.html}</span></div>`
    : '';
  return `
<div class="chat-inner">
${parts.flag}${parts.reply}
<header class="chat-head">
<span class="chat-avatar-slot"><span class="chat-avatar"></span><span class="chat-avatar-ring"></span></span>
<span class="chat-identity"><span class="chat-user"></span><span class="chat-badges">${parts.badges}</span></span>
<time class="chat-time">${esc(meta.time)}</time>
</header>
${textBlock}
${parts.media}
</div>`;
}

function resolveFor(meta, config) {
  const personal = resolvePersonal(config, meta.user);
  const descriptor = getSkin((personal && personal.skin) || config.skin);
  return { descriptor, personal };
}

function fillTexts(el, meta) {
  const userEl = el.querySelector('.chat-user');
  if (userEl) userEl.textContent = meta.user;
  const timeEl = el.querySelector('.chat-time');
  if (timeEl && !timeEl.textContent) timeEl.textContent = meta.time;
  if (meta.reply) {
    const rn = el.querySelector('.chat-reply-name');
    const rt = el.querySelector('.chat-reply-text');
    if (rn) rn.textContent = meta.reply.user;
    if (rt) rt.textContent = meta.reply.text;
  }
}

function wireAvatars(el, meta) {
  const av = el.querySelector('.chat-avatar');
  if (av) {
    const initials = String(meta.user || '?').replace(/[^a-zA-Zа-яА-Я0-9]/g, '').substring(0, 2) || '?';
    av.style.setProperty('--avatar-initials', `"${initials}"`);
    AvatarManager.get(meta.user, meta.color).then(url => {
      if (!av.isConnected || !url) return;
      av.style.setProperty('--avatar-img', `url("${url}")`);
      av.classList.add('is-ready');
    }).catch(() => {});
  }
  if (meta.reply) {
    const ra = el.querySelector('.chat-reply-avatar');
    if (ra) {
      AvatarManager.get(meta.reply.user, meta.reply.color).then(url => {
        if (ra.isConnected && url) ra.style.setProperty('--reply-avatar', `url("${url}")`);
      }).catch(() => {});
    }
  }
}

/* ================= ФОТО ИЗ ЧАТА ================= */
function candidatesFor(entry) {
  const list = [proxyUrl(entry.url)];
  if (entry.kind === 'direct') list.push(entry.url);
  const hishi = entry.url.match(/^https?:\/\/(?:www\.)?img\.hishi\.icu\/post\/([\w-]+)/i);
  if (hishi) {
    list.push(
      `https://img.hishi.icu/img/${hishi[1]}`,
      `https://img.hishi.icu/i/${hishi[1]}.png`,
      `https://img.hishi.icu/post/${hishi[1]}.png`
    );
  }
  const imgur = entry.url.match(/^https?:\/\/(?:www\.)?imgur\.com\/(\w+)$/i);
  if (imgur) list.push(`https://i.imgur.com/${imgur[1]}.png`, `https://i.imgur.com/${imgur[1]}.jpg`);
  return list;
}

function wireImage(box, entry) {
  const img = box.querySelector('.chat-img');
  if (!img || !entry) { box.dataset.state = 'error'; return; }
  const token = (box._imgToken = (box._imgToken || 0) + 1);
  const list = candidatesFor(entry);
  let i = 0;
  let resolving = false;
  const current = () => box._imgToken === token;
  const fail = () => { if (current()) box.dataset.state = 'error'; };
  const next = () => {
    if (!current()) return;
    if (i < list.length) { img.src = list[i++]; return; }
    if (entry.kind === 'page' && !resolving) {
      resolving = true;
      fetch(entry.url, { mode: 'cors' })
        .then(r => (r.ok ? r.text() : ''))
        .then(html => {
          const m = html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i)
            || html.match(/<img[^>]+src=["']([^"']+)["']/i);
          if (m && current()) img.src = new URL(m[1], entry.url).href;
          else fail();
        })
        .catch(fail);
      return;
    }
    fail();
  };
  img.onload = () => { if (current()) box.dataset.state = 'ready'; };
  img.onerror = next;
  next();
}

function wireImages(el, meta) {
  const images = Array.isArray(meta.images) ? meta.images : [];
  el.querySelectorAll('.chat-img-box').forEach(box => {
    const idx = Number(box.dataset.idx || 0);
    wireImage(box, images[idx]);
  });
}

/* ================= КАРТОЧКИ ССЫЛОК ================= */
/** Короткий читаемый адрес для запасного вида: без протокола и хвостовой slashes. */
function shortUrl(url, max = 64) {
  let s = String(url || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (s.length > max) s = s.slice(0, max - 1) + '…';
  return s;
}

function paintLinkFallback(box, entry) {
  box.dataset.state = 'error';
  const host = box.querySelector('.chat-link-host');
  const title = box.querySelector('.chat-link-title');
  const desc = box.querySelector('.chat-link-desc');
  const by = box.querySelector('.chat-link-by');
  if (host) host.textContent = entry.host || 'ссылка';
  if (title) title.textContent = entry.kind === 'page' ? 'Ссылка из чата' : 'Видео YouTube';
  if (desc) desc.textContent = shortUrl(entry.url);
  if (by) by.textContent = '';
}

function paintLink(box, entry, card) {
  box.dataset.state = 'ready';
  box.dataset.kind = card.kind || entry.kind;
  const host = box.querySelector('.chat-link-host');
  const title = box.querySelector('.chat-link-title');
  const desc = box.querySelector('.chat-link-desc');
  const by = box.querySelector('.chat-link-by');
  const dur = box.querySelector('.chat-link-dur');
  const badge = box.querySelector('.chat-link-badge');
  const img = box.querySelector('.chat-link-img');

  if (host) host.textContent = card.siteName || card.host || entry.host;
  if (title) title.textContent = card.title || shortUrl(entry.url);
  if (desc) desc.textContent = card.description || '';
  if (by) by.textContent = card.author || '';
  if (dur) dur.textContent = card.duration || '';
  if (badge) badge.innerHTML = (card.kind === 'page') ? ic('globe') : ic('play');

  if (img && card.thumbnail) {
    img.onload = () => { if (box.isConnected) box.dataset.thumb = 'on'; };
    img.onerror = () => { if (box.isConnected) box.dataset.thumb = 'off'; };
    img.src = proxyUrl(card.thumbnail);
  } else if (box) {
    box.dataset.thumb = 'off';
  }
}

function wireLink(box, entry) {
  if (!entry) { box.dataset.state = 'error'; return; }
  const token = (box._linkToken = (box._linkToken || 0) + 1);
  const current = () => box._linkToken === token && box.isConnected;
  const cached = LinkPreview.cached(entry.url);
  if (cached && cached.ok) paintLink(box, entry, cached);
  LinkPreview.get(entry.url)
    .then(card => {
      if (!current()) return;
      if (!card || !card.ok) { paintLinkFallback(box, entry); return; }
      paintLink(box, entry, card);
    })
    .catch(() => { if (current()) paintLinkFallback(box, entry); });
}

function wireLinks(el, meta) {
  const links = Array.isArray(meta.links) ? meta.links : [];
  el.querySelectorAll('.chat-link').forEach(box => {
    const idx = Number(box.dataset.idx || 0);
    wireLink(box, links[idx]);
  });
}

/** Акцент: личный → fixed → цвет ника Twitch. Плюс тон скина для вложений. */
export function paintBubble(el, meta, config) {
  const personal = resolvePersonal(config, meta.user);
  const accent = (personal && personal.accent)
    || (config.accentMode === 'fixed' ? config.accentColor : meta.color);
  const skinId = el._skinId || config.skin;
  el.dataset.skin = skinId;
  el.dataset.kind = meta.kind;
  el.dataset.user = String(meta.user || '').toLowerCase();
  el.dataset.tone = getSkin(skinId).tone === 'light' ? 'light' : 'dark';
  el.style.setProperty('--user-color', accent);
  el.style.setProperty('--user-rgb', rgbString(accent));
  el.style.setProperty('--user2-rgb', rgbString(shiftHue(accent, 140)));
}

export function mountEffects(el, meta, config) {
  const skin = getSkin(el._skinId);
  if (!skin.effects || typeof skin.effects.onMount !== 'function') return;
  try {
    const ret = skin.effects.onMount(el, {
      meta, config,
      accent: el.style.getPropertyValue('--user-color')
    });
    if (typeof ret === 'function') effectCleanups.set(el, ret);
  } catch (e) {
    console.error(`[Chat:skin] Эффект "${skin.id}" не запустился:`, e);
  }
}

export function unmountEffects(el) {
  const skin = getSkin(el._skinId);
  const fn = effectCleanups.get(el);
  effectCleanups.delete(el);
  try {
    if (fn) fn();
    else if (skin.effects && typeof skin.effects.onUnmount === 'function') skin.effects.onUnmount(el);
  } catch (e) {
    console.warn(`[Chat:skin] Очистка эффекта "${skin.id}" упала:`, e);
  }
}

function buildContent(el, meta, config) {
  const { descriptor } = resolveFor(meta, config);
  ensureSkinCss(descriptor).catch(() => {});
  const parts = buildBubbleParts(meta);
  let skinId = descriptor.id;
  let html;
  try {
    const tpl = descriptor.template || defaultBubbleTemplate;
    html = tpl(meta, parts);
    if (typeof html !== 'string' || !html) throw new Error('template вернул не строку');
  } catch (e) {
    console.error(`[Chat:skin] Шаблон "${descriptor.id}" упал — fallback на дефолтный скелет:`, e);
    skinId = DEFAULT_SKIN;
    html = defaultBubbleTemplate(meta, parts);
  }
  el.innerHTML = html;
  el._skinId = skinId;
  const hasAttach = (meta.images && meta.images.length) || (meta.links && meta.links.length);
  el.dataset.media = hasAttach ? 'on' : 'off';
  fillTexts(el, meta);
  wireAvatars(el, meta);
  wireImages(el, meta);
  wireLinks(el, meta);
  paintBubble(el, meta, config);
  mountEffects(el, meta, config);
}

export function createBubble(meta, config) {
  const el = document.createElement('article');
  el.className = 'chat-block is-in';
  el.dataset.id = meta.id;
  buildContent(el, meta, config);
  return el;
}

/** Полная пересборка: смена скина или состава вложений. */
export function rebuildBubble(el, meta, config) {
  unmountEffects(el);
  buildContent(el, meta, config);
}

/** Живой апдейт при смене конфига: сменился скин — пересборка структуры, иначе только перекраска. */
export function repaintBubble(el, meta, config) {
  const { descriptor } = resolveFor(meta, config);
  if (descriptor.id !== el._skinId) {
    rebuildBubble(el, meta, config);
    return;
  }
  paintBubble(el, meta, config);
}