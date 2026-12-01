/* ФАЙЛ: widgets/shoutout/dashboard/stage.js — v1 (стенд 1920×1080: мок сцены + iframe настоящего виджета, без off-затемнения) */
import { WIDGET_W, WIDGET_H, setText } from './constants.js';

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
    const stage = document.getElementById('so-stage');
    this.resizeObs = new ResizeObserver(() => this.scale());
    if (stage) this.resizeObs.observe(stage);
    this.createIframe();
    console.log('[ShoutoutDash:stage] смонтирован');
  }

  unmount() {
    if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
    this.destroyIframe();
  }

  refresh() {
    this.destroyIframe();
    this.createIframe();
  }

  createIframe() {
    if (this.iframe) return;
    const host = document.getElementById('so-frame-host');
    if (!host) return;
    this.loaded = false;
    const loading = document.getElementById('so-stage-loading');
    if (loading) loading.classList.remove('is-hidden');
    const f = document.createElement('iframe');
    f.id = 'so-preview-iframe';
    f.className = 'so-iframe';
    f.title = 'Превью рекламы стримера';
    f.setAttribute('scrolling', 'no');
    f.src = `widgets/shoutout/index.html?preview=1&cb=${Date.now()}`;
    f.onload = () => {
      if (this.iframe !== f) return;
      this.loaded = true;
      const l = document.getElementById('so-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.scale();
      this.store.broadcastAction('SHOUTOUT_REQUEST_STATE', {});
    };
    f.onerror = () => {
      if (this.iframe !== f) return;
      const l = document.getElementById('so-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.toast.error('Не удалось загрузить превью виджета.');
    };
    host.appendChild(f);
    this.iframe = f;
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.loaded) {
        const l = document.getElementById('so-stage-loading');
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
    document.querySelectorAll('iframe#so-preview-iframe').forEach(f => f.remove());
    this.loaded = false;
  }

  scale() {
    const stage = document.getElementById('so-stage');
    const inner = document.getElementById('so-stage-inner');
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
    const playing = Boolean(live && live.playing);
    const queue = live ? live.queue : 0;
    const stage = document.getElementById('so-stage');
    if (stage) stage.classList.toggle('is-live', playing);
    const loading = document.getElementById('so-stage-loading');
    if (loading && this.loaded) loading.classList.add('is-hidden');
    setText('so-hud-state', playing ? 'В ЭФИРЕ' : 'ОЖИДАНИЕ');
    const stateChip = document.getElementById('so-hud-state');
    if (stateChip) stateChip.classList.toggle('is-live', playing);
    setText('so-hud-queue', `ОЧЕРЕДЬ: ${queue}`);
    const queueChip = document.getElementById('so-hud-queue');
    if (queueChip) queueChip.classList.toggle('is-warn', queue > 0);
    this.scale();
  }
}