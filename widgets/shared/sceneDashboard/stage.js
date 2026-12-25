// ФАЙЛ: widgets/shared/sceneDashboard/stage.js
/* ФАЙЛ: widgets/shared/sceneDashboard/stage.js — v1
* СТЕНД ЭКРАНА СЦЕНЫ: iframe настоящего виджета, режимы «Сцена / Крупно»,
* направляющие, масштабирование под размер контейнера.
*
* Вынесено из sceneDashboard.js v2 без изменений геометрии и таймингов.
* ЕДИНСТВЕННОЕ ОТЛИЧИЕ ОТ МОНОЛИТА: store и toast приходят в конструктор.
* Модульный синглтон ctx больше не читается — стенд не знает о жизненном
* цикле дашборда, только о своём iframe.
*/
import { KINDS, CARD_ZOOM, CARD_DX } from './constants.js';
import { SCENE_W, SCENE_H, setText } from '../sceneScreens.js';

export class Stage {
constructor({ kind, store, toast }) {
this.kind = kind;
this.store = store;
this.toast = toast;
this.iframe = null;
this.loaded = false;
this.resizeObs = null;
this.loadTimer = null;
this.view = 'scene';
}
mount(params) {
this.view = params?.view === 'card' ? 'card' : 'scene';
const stage = document.getElementById('sc-stage');
this.resizeObs = new ResizeObserver(() => this.scale());
if (stage) this.resizeObs.observe(stage);
this.createIframe();
console.log('[SceneDash:stage] смонтирован', this.kind, this.view);
}
unmount() {
if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
this.destroyIframe();
}
setParams(params) {
const next = params?.view === 'card' ? 'card' : 'scene';
if (next !== this.view) { this.view = next; this.scale(); }
const guides = document.getElementById('sc-guides');
if (guides) guides.classList.toggle('is-hidden', params?.guides !== '1');
const stage = document.getElementById('sc-stage');
if (stage) stage.dataset.view = this.view;
setText('sc-hud-view', this.view === 'card' ? 'КАРТОЧКА' : 'СЦЕНА 1920×1080');
}
refresh() { this.destroyIframe(); this.createIframe(); }
createIframe() {
if (this.iframe) return;
const host = document.getElementById('sc-frame-host');
if (!host) return;
this.loaded = false;
const loading = document.getElementById('sc-stage-loading');
if (loading) loading.classList.remove('is-hidden');
const f = document.createElement('iframe');
f.id = 'sc-preview-iframe';
f.className = 'sc-iframe';
f.title = 'Превью экрана сцены';
f.setAttribute('scrolling', 'no');
f.src = `${KINDS[this.kind].widgetPath}?preview=1&cb=${Date.now()}`;
f.onload = () => {
if (this.iframe !== f) return;
this.loaded = true;
const l = document.getElementById('sc-stage-loading');
if (l) l.classList.add('is-hidden');
this.scale();
this.store.broadcastAction(KINDS[this.kind].requestAction, {});
};
f.onerror = () => {
if (this.iframe !== f) return;
const l = document.getElementById('sc-stage-loading');
if (l) l.classList.add('is-hidden');
if (this.toast) this.toast.error('Не удалось загрузить превью экрана.');
};
host.appendChild(f);
this.iframe = f;
clearTimeout(this.loadTimer);
this.loadTimer = setTimeout(() => {
if (!this.loaded) {
const l = document.getElementById('sc-stage-loading');
if (l) l.classList.add('is-hidden');
}
}, 6000);
this.scale();
}
destroyIframe() {
clearTimeout(this.loadTimer);
this.loadTimer = null;
if (this.iframe) {
const f = this.iframe;
this.iframe = null;
try { f.src = 'about:blank'; } catch (e) {}
f.remove();
}
document.querySelectorAll('iframe#sc-preview-iframe').forEach(f => f.remove());
this.loaded = false;
}
scale() {
const stage = document.getElementById('sc-stage');
const inner = document.getElementById('sc-stage-inner');
if (!stage || !inner) return;
const w = stage.clientWidth;
const h = stage.clientHeight;
if (w <= 0 || h <= 0) return;
const fit = Math.min(w / SCENE_W, h / SCENE_H) * 0.97;
inner.style.width = `${SCENE_W}px`;
inner.style.height = `${SCENE_H}px`;
if (this.view === 'card') {
const s = fit * CARD_ZOOM;
inner.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)}) translate(${CARD_DX}px, 0px)`;
} else {
inner.style.transform = `translate(-50%, -50%) scale(${fit.toFixed(4)})`;
}
}
evaluate() {
const loading = document.getElementById('sc-stage-loading');
if (loading && this.loaded) loading.classList.add('is-hidden');
this.scale();
}
}