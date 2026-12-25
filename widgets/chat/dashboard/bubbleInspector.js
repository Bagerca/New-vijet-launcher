// ФАЙЛ: widgets/chat/dashboard/bubbleInspector.js
/* ФАЙЛ: widgets/chat/dashboard/bubbleInspector.js — v1
* ДЕТАЛЬНЫЙ ОСМОТР БАБЛА ПОВЕРХ ВЕРХНЕГО СТЕНДА.
*
* Открывается кнопкой «Посмотреть» в панели кастомных баблов и живёт внутри
* #dk-stage: тот же кадр, что и превью, но поверх него — увеличенный НАСТОЯЩИЙ
* бабл, собранный боевым рендерером (createBubble), с реальными токенами,
* флагами, аватаром, смайлами, ответом и фото.
*
* Управление: масштаб −/+ (CSS zoom — раскладку тоже увеличивает, поэтому
* скролл честный), четыре образца сообщения, повтор входной анимации,
* закрытие кнопкой / Esc / кликом по фону.
*
* Осмотр не зависит от мастера: он показывает сам скин (customBubbles:false,
* userSkins:{}), чтобы перекрытия не подменяли выбранный вид.
*/
import { normalizeChatConfig, chatTokens, chatFlags, tokensToStyle } from '../config.js';
import { getSkin, customSkins } from '../skins.js';
import { createBubble, unmountEffects } from '../runtime/bubbleRenderer.js';
import { fromTest, detectImages, stripImageUrls } from '../runtime/messageSource.js';
import { ic, esc } from './constants.js';

const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2.4;
const ZOOM_STEP = 0.2;

const SAMPLES = [
{ id: 'text', label: 'Текст', data: { user: 'BAGERcaa', color: '#8fd0e0', text: 'Привет из Hallownest! Сегодня идём за Заражением.', badges: { broadcaster: true } } },
{ id: 'emotes', label: 'Смайлы', data: { user: 'BAGERcaa', color: '#8fd0e0', text: 'Kappa LUL Keepo это было легендарно', badges: { mod: true } } },
{ id: 'reply', label: 'Ответ', data: { user: 'BAGERcaa', color: '#8fd0e0', text: 'да, сегодня до победы', badges: { subscriber: true }, reply: { user: 'ksusha__sher', color: '#ff4d85', text: 'го катку сегодня?' } } },
{ id: 'photo', label: 'Фото', data: { user: 'BAGERcaa', color: '#8fd0e0', text: 'https://img.hishi.icu/post/niqPWkJ6QOu2FgNTQmllpQ', badges: { mod: true } } }
];

export class BubbleInspector {
constructor({ store, toast }) {
this.store = store;
this.toast = toast;
this.el = null;
this.stage = null;
this.bubble = null;
this.skinId = null;
this.sample = 'text';
this.zoom = 1;
this._sig = '';
this._onClick = null;
this._mounted = false;
}

get isOpen() { return Boolean(this.el) && !this.el.classList.contains('is-hidden'); }

mount(root) {
const host = root.querySelector('#dk-stage');
if (!host) {
console.warn('[ChatDash:inspector] #dk-stage не найден — осмотр недоступен');
return;
}
const el = document.createElement('div');
el.className = 'cd-insp is-hidden';
el.id = 'cd-insp';
el.setAttribute('role', 'region');
el.setAttribute('aria-label', 'Детальный осмотр бабла');
el.innerHTML = `
<header class="cd-insp-head">
<span class="cd-insp-ic">${ic('search')}</span>
<span class="cd-insp-titles">
<span class="cd-insp-title" id="cd-insp-title">—</span>
<span class="cd-insp-sub" id="cd-insp-sub">Детальный осмотр</span>
</span>
<span class="cd-insp-zoom" role="group" aria-label="Масштаб осмотра">
<button class="cd-insp-btn" type="button" data-cd-insp="zoom-out" title="Уменьшить" aria-label="Уменьшить">${ic('minus')}</button>
<span class="cd-insp-zoom-val" id="cd-insp-zoom">×1.0</span>
<button class="cd-insp-btn" type="button" data-cd-insp="zoom-in" title="Увеличить" aria-label="Увеличить">${ic('plus')}</button>
</span>
<button class="cd-insp-btn is-close" type="button" data-cd-insp="close" title="Закрыть осмотр (Esc)" aria-label="Закрыть осмотр">${ic('close')}</button>
</header>
<div class="cd-insp-samples" role="group" aria-label="Образец сообщения">
${SAMPLES.map(s => `<button class="cd-insp-chip ${s.id === 'text' ? 'is-active' : ''}" type="button" data-cd-insp="sample" data-arg="${s.id}" aria-pressed="${s.id === 'text'}">${esc(s.label)}</button>`).join('')}
</div>
<div class="cd-insp-body" id="cd-insp-body">
<div class="cd-insp-stage" id="cd-insp-stage"></div>
</div>
<footer class="cd-insp-foot">
<span class="cd-insp-note" id="cd-insp-note">Бабл собран боевым рендерером: токены, аватар, смайлы и фото — как в OBS.</span>
<button class="cd-insp-replay" type="button" data-cd-insp="replay">${ic('sync')} Проиграть появление</button>
</footer>`;
host.appendChild(el);
this.el = el;
this.stage = el.querySelector('#cd-insp-stage');
this._mounted = true;
this._onClick = (e) => this._click(e);
el.addEventListener('click', this._onClick);
console.log('[ChatDash:inspector] смонтирован поверх стенда');
}

unmount() {
this._clearBubble();
if (this.el && this._onClick) this.el.removeEventListener('click', this._onClick);
if (this.el) this.el.remove();
this.el = null;
this.stage = null;
this._mounted = false;
this._sig = '';
}

_conf() { return normalizeChatConfig(this.store.getState().config.widgets.chat); }

/** Конфиг осмотра: выбранный скин, полная ширина, без перекрытий. */
_inspectConfig() {
const c = this._conf();
return { ...c, skin: this.skinId, customBubbles: false, userSkins: {}, width: 500, widthMode: 'fixed' };
}

open(skinId) {
if (!this._mounted || !this.el) return;
const known = customSkins().some(s => s.id === skinId) || getSkin(skinId).id === skinId;
if (!known) { this.toast.error('Такой бабл не зарегистрирован.'); return; }
this.skinId = getSkin(skinId).id;
this.el.classList.remove('is-hidden');
this._sig = '';
this._render(true);
const close = this.el.querySelector('[data-cd-insp="close"]');
if (close) close.focus();
console.log('[ChatDash:inspector] открыт', this.skinId);
}

close() {
if (!this.el || this.el.classList.contains('is-hidden')) return;
this.el.classList.add('is-hidden');
this._clearBubble();
this._sig = '';
const view = document.getElementById('cd-cb-view');
if (view) view.focus();
}

onKey(e) {
if (!this.isOpen) return false;
if (e.key === 'Escape') { e.preventDefault(); this.close(); return true; }
if (e.key === '+' || e.key === '=') { e.preventDefault(); this._zoom(ZOOM_STEP); return true; }
if (e.key === '-') { e.preventDefault(); this._zoom(-ZOOM_STEP); return true; }
return false;
}

_click(e) {
if (e.target === this.el) { this.close(); return; }
const btn = e.target.closest('[data-cd-insp]');
if (!btn || btn.disabled) return;
const act = btn.getAttribute('data-cd-insp');
e.preventDefault();
e.stopPropagation();
if (act === 'close') { this.close(); return; }
if (act === 'zoom-in') { this._zoom(ZOOM_STEP); return; }
if (act === 'zoom-out') { this._zoom(-ZOOM_STEP); return; }
if (act === 'replay') { this._render(true); return; }
if (act === 'sample') {
const id = btn.getAttribute('data-arg');
if (!SAMPLES.some(s => s.id === id)) return;
this.sample = id;
this.el.querySelectorAll('[data-cd-insp="sample"]').forEach(b => {
const on = b.getAttribute('data-arg') === id;
b.classList.toggle('is-active', on);
b.setAttribute('aria-pressed', on ? 'true' : 'false');
});
this._render(true);
}
}

_zoom(delta) {
const next = Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoom + delta)) * 10) / 10;
if (next === this.zoom) return;
this.zoom = next;
this._applyZoom();
}

_applyZoom() {
if (!this.stage) return;
// zoom увеличивает и раскладку: скролл осмотра остаётся честным на любом масштабе.
this.stage.style.zoom = String(this.zoom);
const label = document.getElementById('cd-insp-zoom');
if (label) label.textContent = `×${this.zoom.toFixed(1)}`;
const out = this.el.querySelector('[data-cd-insp="zoom-out"]');
const inc = this.el.querySelector('[data-cd-insp="zoom-in"]');
if (out) out.disabled = this.zoom <= ZOOM_MIN + 0.001;
if (inc) inc.disabled = this.zoom >= ZOOM_MAX - 0.001;
}

_clearBubble() {
if (this.bubble) {
try { unmountEffects(this.bubble); } catch (e) { /* эффект уже снят */ }
this.bubble.remove();
this.bubble = null;
}
if (this.stage) this.stage.innerHTML = '';
}

_render(force) {
if (!this.isOpen || !this.stage) return;
const cfg = this._inspectConfig();
const skin = getSkin(this.skinId);
const sample = SAMPLES.find(s => s.id === this.sample) || SAMPLES[0];

const title = document.getElementById('cd-insp-title');
if (title && title.textContent !== skin.title) title.textContent = skin.title;
const sub = document.getElementById('cd-insp-sub');
const subText = `Детальный осмотр · образец «${sample.label}» · ник ${sample.data.user}`;
if (sub && sub.textContent !== subText) sub.textContent = subText;
const note = document.getElementById('cd-insp-note');
if (note && note.textContent !== skin.hint) note.textContent = skin.hint || 'Бабл собран боевым рендерером.';

const style = tokensToStyle(chatTokens(cfg));
const flags = chatFlags(cfg);
const sig = JSON.stringify([this.skinId, this.sample, style, flags]);
if (!force && sig === this._sig) { this._applyZoom(); return; }
this._sig = sig;

this._clearBubble();
this.stage.setAttribute('style', style);
Object.entries(flags).forEach(([k, v]) => this.stage.setAttribute(k, v));

const meta = fromTest(sample.data);
try {
const images = detectImages(meta.text, cfg);
meta.images = images;
if (images.length) meta.html = stripImageUrls(meta.html, images);
} catch (e) {
console.warn('[ChatDash:inspector] Детект фото упал:', e);
meta.images = [];
}

try {
this.bubble = createBubble(meta, cfg);
this.stage.appendChild(this.bubble);
} catch (e) {
console.error('[ChatDash:inspector] Бабл не собрался:', e);
this.toast.error('Не удалось собрать бабл для осмотра.');
}
this._applyZoom();
}

/** Вызывается из evaluate дашборда: пересобрать только при смене токенов. */
sync() {
if (!this.isOpen) return;
this._render(false);
}
}