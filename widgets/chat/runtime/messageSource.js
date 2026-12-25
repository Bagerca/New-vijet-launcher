// ФАЙЛ: widgets/chat/runtime/messageSource.js
/* ФАЙЛ: widgets/chat/runtime/messageSource.js — v3 (предпоказ ссылок + decorateMessage)
*
* НОВОЕ В v3:
*   detectLinks / stripLinkUrls — ссылки-кандидаты на карточку. Разбор YouTube
*   делегирован единому парсеру data/youtube.js (своей копии regex здесь нет).
*   decorateMessage(meta, config) — ЕДИНАЯ точка навешивания вложений:
*   считает фото и ссылки от исходного html и вырезает их адреса из текста.
*   Ею пользуются и приём сообщения, и пересборка живых баблов при смене
*   настроек вложений — поэтому выключенный тумблер возвращает ссылку текстом,
*   а не оставляет пустое сообщение.
*
* СОХРАНЕНО ИЗ v2: fromTwitch / fromTest, детект фото-ссылок из расширений,
*   stripImageUrls, экранирование, бейджи, счётчик смайлов.
*/
import { WidgetCore } from '../../shared/WidgetCore.js';
import { splitList } from '../config.js';
import { youTubeVideoId, parseYouTube } from '../../../data/youtube.js';

export const BADGE_DEFS = [
{ key: 'broadcaster', id: 'broadcaster', label: 'HOST', title: 'Стример' },
{ key: 'mod', id: 'mod', label: 'MOD', title: 'Модератор' },
{ key: 'vip', id: 'vip', label: 'VIP', title: 'VIP' },
{ key: 'artist', id: 'artist', label: 'ART', title: 'Художник' },
{ key: 'founder', id: 'founder', label: 'FND', title: 'Основатель' },
{ key: 'subscriber', id: 'sub', label: 'SUB', title: 'Подписчик' }
];

const TEST_EMOTES = {
Kappa: '25', LUL: '425618', Keepo: '1902', Kreygasm: '41',
BibleThump: '86', WutFace: '28087', HeyGuys: '30259', SeemGood: '64138',
PogChamp: '305954156', CoolStoryBob: '123171'
};

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const DIRECT_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp)(\?|#|$)/i;
const MAX_IMAGES_PER_MESSAGE = 4;

export function esc(s) {
return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function nowTime() {
try { return new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); }
catch (e) { return '--:--'; }
}

export function countEmotes(emotes) {
if (!emotes) return 0;
return Object.values(emotes).reduce((s, p) => s + (Array.isArray(p) ? p.length : 0), 0);
}

export function buildTestEmotes(text) {
const emotes = {};
Object.keys(TEST_EMOTES).forEach(name => {
let from = 0;
while (true) {
const idx = text.indexOf(name, from);
if (idx < 0) break;
const before = idx === 0 ? ' ' : text[idx - 1];
const after = idx + name.length >= text.length ? ' ' : text[idx + name.length];
if (/\s/.test(before) && /\s/.test(after)) {
const id = TEST_EMOTES[name];
emotes[id] = emotes[id] || [];
emotes[id].push(`${idx}-${idx + name.length - 1}`);
}
from = idx + name.length;
}
});
return Object.keys(emotes).length ? emotes : null;
}

/**
* Классификация ссылки как «фото из чата».
* kind 'direct' — URL уже указывает на файл картинки;
* kind 'page'   — страница доверенного хоста (img.hishi.icu/post/… от расширения).
*/
export function classifyImageUrl(url, c) {
let u;
try { u = new URL(url); } catch (e) { return null; }
if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
const host = u.hostname.toLowerCase().replace(/^www\./, '');
const trusted = splitList(c.imageHosts).some(h => h && (host === h || host.endsWith('.' + h)));
const direct = DIRECT_EXT_RE.test(u.pathname);
if (direct && (c.imageAllHosts || trusted)) return { url: u.href, host, kind: 'direct' };
if (trusted) return { url: u.href, host, kind: 'page' };
return null;
}

function scanUrls(text) {
const out = [];
const src = String(text || '');
URL_RE.lastIndex = 0;
let m;
while ((m = URL_RE.exec(src)) !== null) {
out.push(m[0].replace(/[.,!?;:]+$/, ''));
if (out.length > 24) break;
}
return out;
}

export function detectImages(text, c) {
if (!c || c.showImages === false) return [];
const out = [];
const seen = new Set();
for (const url of scanUrls(text)) {
if (out.length >= MAX_IMAGES_PER_MESSAGE) break;
if (seen.has(url)) continue;
const entry = classifyImageUrl(url, c);
if (entry) { seen.add(url); out.push(entry); }
}
return out;
}

/**
* Ссылки-кандидаты на карточку предпоказа.
* Фото уже показаны картинкой — их адреса в карточки не дублируются.
* Разбор YouTube — единым парсером data/youtube.js.
*/
export function detectLinks(text, c, images) {
if (!c || c.showLinkPreviews === false) return [];
const max = Math.max(1, Math.min(4, Number(c.linkPreviewMax) || 2));
const taken = new Set((images || []).map(i => i.url));
const out = [];
const seen = new Set();
for (const url of scanUrls(text)) {
if (out.length >= max) break;
if (taken.has(url) || seen.has(url)) continue;
if (DIRECT_EXT_RE.test(url)) continue;
let u;
try { u = new URL(url); } catch (e) { continue; }
if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
const host = u.hostname.toLowerCase().replace(/^www\./, '');
const videoId = youTubeVideoId(url);
const parsed = parseYouTube(url);
const isYt = /(^|\.)youtube\.com$/.test(host) || /(^|\.)youtu\.be$/.test(host);
let kind = 'page';
if (isYt && videoId) kind = 'youtube';
else if (isYt && parsed && parsed.type === 'playlist') kind = 'youtube-playlist';
seen.add(url);
out.push({ url: u.href, host, kind, videoId: isYt ? (videoId || '') : '' });
}
return out;
}

function stripUrls(html, entries) {
let out = String(html || '');
(entries || []).forEach(entry => {
const url = entry.url;
out = out.split(url).join('');
out = out.split(esc(url)).join('');
});
return out.replace(/\s{2,}/g, ' ').trim();
}

/** Убирает фото-ссылки из уже собранного HTML, не трогая позиции смайлов. */
export function stripImageUrls(html, images) { return stripUrls(html, images); }

/** Убирает адреса ссылок, у которых будет своя карточка. */
export function stripLinkUrls(html, links) { return stripUrls(html, links); }

/**
* ЕДИНАЯ точка навешивания вложений на сообщение.
* Исходный html сохраняется в meta.htmlRaw — поэтому пересборка при смене
* настроек возвращает адреса обратно в текст, ничего не теряется.
*/
export function decorateMessage(meta, c) {
if (!meta) return meta;
if (typeof meta.htmlRaw !== 'string') meta.htmlRaw = String(meta.html || '');
const images = detectImages(meta.text, c);
const links = detectLinks(meta.text, c, images);
let html = meta.htmlRaw;
if (images.length) html = stripImageUrls(html, images);
if (links.length) html = stripLinkUrls(html, links);
meta.images = images;
meta.links = links;
meta.html = html;
return meta;
}

export function fromTwitch(tags, message) {
const user = tags['display-name'] || tags.username || 'Зритель';
const color = tags.color || '#ff4d85';
let text = String(message || '').trim();
let reply = null;
if (tags['reply-parent-msg-id']) {
const rUser = tags['reply-parent-display-name'] || tags['reply-parent-user-login'] || 'зритель';
let rBody = String(tags['reply-parent-msg-body'] || '').replace(/\\s/g, ' ');
const m1 = `@${rUser}`;
const m2 = `@${tags['reply-parent-user-login']}`;
if (text.toLowerCase().startsWith(m1.toLowerCase())) text = text.substring(m1.length).trim();
else if (m2 && text.toLowerCase().startsWith(m2.toLowerCase())) text = text.substring(m2.length).trim();
rBody = rBody.replace(/^@[a-zA-Z0-9_]+\s+/, '').trim();
reply = { user: rUser, text: rBody, color: tags['reply-parent-user-color'] || '#a1a1aa' };
}
const b = tags.badges || {};
return {
id: tags.id || ('tw-' + Date.now() + Math.random().toString(36).slice(2, 6)),
user, color, text,
html: WidgetCore.parseMessageToHTML(text, tags.emotes),
time: nowTime(),
kind: tags['first-msg'] === '1' ? 'first' : (tags['msg-id'] === 'highlighted-message' ? 'highlight' : 'normal'),
badges: {
broadcaster: b.broadcaster === '1',
mod: tags.mod === true || b.moderator === '1',
vip: b.vip === '1',
subscriber: tags.subscriber === true || Boolean(b.subscriber || b.founder),
founder: b.founder === '1',
artist: b.artist === '1'
},
emoteCount: countEmotes(tags.emotes),
reply,
images: [],
links: []
};
}

export function fromTest(p) {
const d = p || {};
const user = String(d.user || 'Зритель').trim().substring(0, 28) || 'Зритель';
const color = /^#[0-9a-f]{6}$/i.test(String(d.color || '')) ? String(d.color) : '#00e5ff';
const text = String(d.text || 'Привет, стрим!').substring(0, 400);
const emotes = buildTestEmotes(text);
const b = d.badges || {};
return {
id: 'test-' + Date.now() + Math.random().toString(36).slice(2, 7),
user, color, text,
html: WidgetCore.parseMessageToHTML(text, emotes),
time: nowTime(),
kind: d.first ? 'first' : (d.highlighted ? 'highlight' : 'normal'),
badges: {
broadcaster: !!b.broadcaster, mod: !!b.mod, vip: !!b.vip,
subscriber: !!b.subscriber, founder: !!b.founder, artist: !!b.artist
},
emoteCount: countEmotes(emotes),
reply: d.reply && d.reply.text ? {
user: String(d.reply.user || 'зритель').substring(0, 28),
text: String(d.reply.text).substring(0, 160),
color: /^#[0-9a-f]{6}$/i.test(String(d.reply.color || '')) ? String(d.reply.color) : '#a1a1aa'
} : null,
images: [],
links: []
};
}