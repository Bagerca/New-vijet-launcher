// ФАЙЛ: widgets/chat/skins.js
/* ФАЙЛ: widgets/chat/skins.js — v6 (системные назначения + точечное отключение)
*
* НОВОЕ В v6:
*   resolvePersonal() сначала смотрит перекрытие из конфига, затем СИСТЕМНЫЙ
*   реестр (custom/registry.js). Бабл из реестра включён по умолчанию —
*   назначать его вручную не нужно.
*   Перекретие может ОТКЛЮЧАТЬ бабл: userSkins[nick] === false либо
*   { enabled: false }. Мастер customBubbles:false гасит все баблы разом.
*   personalAssignments() — эффективный список для дашборда: системные и
*   ручные назначения, их вид, состояние и признак перекрытия.
*
* СОХРАНЕНО: реестр registerSkin (css/template/effects), builtin-защита,
* ensureSkinCss, isCustomSkin, нормализация id.
*/
import { PERSONAL_BUBBLES, systemBubbleFor } from './custom/registry.js';

const registry = new Map();
const cssPromises = new Map();
const BUILTIN_IDS = new Set();
export const DEFAULT_SKIN = 'glass';
export const SKIN_SAMPLE = { user: 'ksusha__sher', color: '#ff4d85', text: 'го катку, я уже в лобби', time: '21:04' };

export function registerSkin(descriptor) {
try {
if (!descriptor || typeof descriptor !== 'object') throw new Error('descriptor не объект');
const id = String(descriptor.id || '').toLowerCase();
if (!/^[a-z0-9-]{2,24}$/.test(id)) throw new Error(`некорректный id "${id}"`);
if (registry.has(id)) {
if (BUILTIN_IDS.has(id)) console.warn(`[Skins] "${id}" — встроенный скин, перезапись запрещена.`);
else console.warn(`[Skins] "${id}" уже зарегистрирован, пропускаю.`);
return false;
}
const skin = {
id,
title: String(descriptor.title || id),
hint: String(descriptor.hint || ''),
tone: descriptor.tone === 'light' ? 'light' : 'dark',
usesBg: descriptor.usesBg === true,
css: typeof descriptor.css === 'string' && descriptor.css ? descriptor.css : null,
template: typeof descriptor.template === 'function' ? descriptor.template : null,
effects: null,
builtin: descriptor.builtin === true
};
if (descriptor.effects && typeof descriptor.effects === 'object') {
skin.effects = {
onMount: typeof descriptor.effects.onMount === 'function' ? descriptor.effects.onMount : null,
onUnmount: typeof descriptor.effects.onUnmount === 'function' ? descriptor.effects.onUnmount : null
};
}
registry.set(id, skin);
if (skin.builtin) BUILTIN_IDS.add(id);
console.log(`[Skins] зарегистрирован: ${id}${skin.builtin ? ' (builtin)' : ' (custom)'}`);
return true;
} catch (e) {
console.error('[Skins] Регистрация скина провалена:', e);
return false;
}
}

export function listSkins() { return Array.from(registry.values()); }
export function skinIds() { return listSkins().map(s => s.id); }
export function isKnownSkin(id) { return registry.has(String(id || '').toLowerCase()); }
export function getSkin(id) { return registry.get(String(id || '').toLowerCase()) || registry.get(DEFAULT_SKIN); }
export function normalizeSkinId(id) { return getSkin(id).id; }
export function isCustomSkin(id) { const s = getSkin(id); return Boolean(s) && !s.builtin; }
/** Только кастомные баблы — источник выпадающего списка дашборда. */
export function customSkins() { return listSkins().filter(s => !s.builtin); }

function entryEnabled(entry) {
if (entry === false || entry === 'false') return false;
if (entry && typeof entry === 'object' && entry.enabled !== undefined) {
return !(entry.enabled === false || String(entry.enabled) === 'false');
}
return true;
}
function entrySkinId(entry) {
if (typeof entry === 'string') return entry;
if (entry && typeof entry === 'object') return String(entry.skin || '');
return '';
}

/**
* Персональный бабл зрителя.
* Порядок: мастер → перекрытие конфига (в т.ч. отключение) → системный реестр.
* @returns {{skin:string, accent:string|null, params:object, system:boolean}|null}
*/
export function resolvePersonal(config, username) {
if (config && (config.customBubbles === false || String(config.customBubbles) === 'false')) return null;
const nick = String(username || '').trim().toLowerCase();
if (!nick) return null;
const map = (config && config.userSkins) || {};
const entry = map[nick];
if (entry !== undefined && entry !== null) {
if (!entryEnabled(entry)) return null;
const id = entrySkinId(entry);
if (isKnownSkin(id)) {
return {
skin: normalizeSkinId(id),
accent: (entry && typeof entry === 'object' && typeof entry.accent === 'string') ? entry.accent : null,
params: (entry && typeof entry === 'object' && entry.params && typeof entry.params === 'object') ? entry.params : {},
system: false
};
}
}
const sys = systemBubbleFor(nick);
if (sys && isKnownSkin(sys)) {
return { skin: normalizeSkinId(sys), accent: null, params: {}, system: true };
}
return null;
}

/**
* Эффективный список назначений для дашборда: системные + ручные.
* @returns {Array<{nick:string, skin:string, enabled:boolean, origin:'system'|'manual', overridden:boolean}>}
*/
export function personalAssignments(config) {
const map = (config && config.userSkins) || {};
const nicks = new Set([...Object.keys(PERSONAL_BUBBLES), ...Object.keys(map)]);
const out = [];
for (const nick of Array.from(nicks).sort((a, b) => a.localeCompare(b, 'ru'))) {
const sys = systemBubbleFor(nick);
const entry = map[nick];
const has = entry !== undefined && entry !== null;
const enabled = has ? entryEnabled(entry) : true;
const rawSkin = has ? entrySkinId(entry) : '';
const skin = normalizeSkinId(rawSkin || sys || DEFAULT_SKIN);
out.push({
nick,
skin,
enabled,
origin: sys ? 'system' : 'manual',
overridden: Boolean(sys) && has
});
}
return out;
}

/** Идемпотентная ленивая загрузка CSS скина. Никогда не реджектится. */
export function ensureSkinCss(skin) {
if (!skin || !skin.css) return Promise.resolve(true);
if (cssPromises.has(skin.id)) return cssPromises.get(skin.id);
const p = new Promise((resolve) => {
const linkId = `chat-skin-css-${skin.id}`;
const existing = document.getElementById(linkId);
if (existing) {
if (existing.dataset.loaded === '1') { resolve(true); return; }
existing.addEventListener('load', () => resolve(true), { once: true });
existing.addEventListener('error', () => resolve(false), { once: true });
return;
}
const link = document.createElement('link');
link.id = linkId;
link.rel = 'stylesheet';
link.href = skin.css;
link.dataset.loaded = '0';
const timer = setTimeout(() => {
console.warn(`[Skins] CSS "${skin.id}" не успел за 3с — рендерю без ожидания.`);
cssPromises.delete(skin.id);
resolve(false);
}, 3000);
link.onload = () => { clearTimeout(timer); link.dataset.loaded = '1'; resolve(true); };
link.onerror = () => {
clearTimeout(timer);
console.error(`[Skins] CSS "${skin.id}" не загрузился: ${skin.css}`);
link.remove();
cssPromises.delete(skin.id);
resolve(false);
};
document.head.appendChild(link);
});
cssPromises.set(skin.id, p);
return p;
}

/* ================= ВСТРОЕННЫЕ 7 СКИНОВ (CSS-only, стили в bubble.css) ================= */
registerSkin({ id: 'glass', builtin: true, title: 'Стекло', hint: 'Светлый матовый бабл пака. Использует ваши цвета фона и текста.', tone: 'light', usesBg: true });
registerSkin({ id: 'neon', builtin: true, title: 'Неон', hint: 'Тёмная плашка с неоновым контуром по цвету ника.', tone: 'dark', usesBg: false });
registerSkin({ id: 'aurora', builtin: true, title: 'Аврора', hint: 'Двухцветное градиентное свечение: цвет ника + комплементарный.', tone: 'dark', usesBg: false });
registerSkin({ id: 'outline', builtin: true, title: 'Контур', hint: 'Прозрачный бабл: рамка и ник-плашка, максимум воздуха.', tone: 'dark', usesBg: false });
registerSkin({ id: 'sticker', builtin: true, title: 'Стикер', hint: 'Плотная плашка с жёсткой офсетной тенью — комикс.', tone: 'light', usesBg: true });
registerSkin({ id: 'terminal', builtin: true, title: 'Терминал', hint: 'Моноширинный лог со сканлайном. Для техно-стримов.', tone: 'dark', usesBg: false });
registerSkin({ id: 'minimal', builtin: true, title: 'Минимал', hint: 'Без бабла: строка, разделитель, тень для читаемости.', tone: 'dark', usesBg: false });