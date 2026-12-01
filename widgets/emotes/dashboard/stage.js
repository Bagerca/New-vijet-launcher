/* ФАЙЛ: widgets/emotes/dashboard/stage.js — v1 (стенд 1920×1080: мок сцены + iframe настоящего виджета) */
import { WIDGET_W, WIDGET_H, emotesOf, emotesEnabled, modeOf, setText } from './constants.js';

export class StageController {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.iframe = null;
    this.loaded = false;
    this.resizeObs = null;
    this.loadTimer = null;
  }

  mount() {
    const stage = document.getElementById('em-stage');
    this.resizeObs = new ResizeObserver(() => this.scale());
    if (stage) this.resizeObs.observe(stage);
    this.createIframe();
    console.log('[EmotesDash:stage] смонтирован');
  }

  unmount() {
    if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
    this.destroyIframe();
  }

  refresh() { this.destroyIframe(); this.createIframe(); }

  createIframe() {
    if (this.iframe) return;
    const host = document.getElementById('em-frame-host');
    if (!host) return;
    this.loaded = false;
    const loading = document.getElementById('em-stage-loading');
    if (loading) loading.classList.remove('is-hidden');
    const f = document.createElement('iframe');
    f.id = 'em-preview-iframe';
    f.className = 'em-iframe';
    f.title = 'Превью летящих смайлов';
    f.setAttribute('scrolling', 'no');
    f.src = `widgets/emotes/index.html?preview=1&cb=${Date.now()}`;
    f.onload = () => {
      if (this.iframe !== f) return;
      this.loaded = true;
      const l = document.getElementById('em-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.scale();
      this.store.broadcastAction('EMOTES_REQUEST_STATE', {});
    };
    f.onerror = () => {
      if (this.iframe !== f) return;
      const l = document.getElementById('em-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.toast.error('Не удалось загрузить превью виджета.');
    };
    host.appendChild(f);
    this.iframe = f;
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.loaded) {
        const l = document.getElementById('em-stage-loading');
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
    document.querySelectorAll('iframe#em-preview-iframe').forEach(f => f.remove());
    this.loaded = false;
  }

  scale() {
    const stage = document.getElementById('em-stage');
    const inner = document.getElementById('em-stage-inner');
    if (!stage || !inner) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w <= 0 || h <= 0) return;
    const s = Math.min(w / WIDGET_W, h / WIDGET_H) * 0.97;
    inner.style.width = `${WIDGET_W}px`;
    inner.style.height = `${WIDGET_H}px`;
    inner.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
  }

  evaluate(state, live) {
    const c = emotesOf(state);
    const enabled = emotesEnabled(c);
    const mode = live ? live.mode : modeOf(c);
    const active = live ? live.active : 0;
    const stage = document.getElementById('em-stage');
    if (stage) {
      stage.classList.toggle('is-off', !enabled);
      stage.classList.toggle('is-live', enabled && active > 0);
    }
    const off = document.getElementById('em-stage-off');
    if (off) off.classList.toggle('is-hidden', enabled);
    const loading = document.getElementById('em-stage-loading');
    if (loading && this.loaded) loading.classList.add('is-hidden');
    setText('em-hud-mode', mode === 'fountain' ? 'ФОНТАН' : 'ПУЗЫРИ');
    setText('em-hud-active', `${active} В КАДРЕ`);
    const chip = document.getElementById('em-hud-active');
    if (chip) chip.classList.toggle('is-live', active > 0);
    this.scale();
  }
}