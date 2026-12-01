/* ФАЙЛ: widgets/blur/dashboard/stage.js — v1 (стенд 1920×1080: мок сцены + iframe настоящего виджета; без off-затемнения) */
import { WIDGET_W, WIDGET_H, blurOf, blurEnabled, setText } from './constants.js';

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
    const stage = document.getElementById('bl-stage');
    this.resizeObs = new ResizeObserver(() => this.scale());
    if (stage) this.resizeObs.observe(stage);
    this.createIframe();
    console.log('[BlurDash:stage] смонтирован');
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
    const host = document.getElementById('bl-frame-host');
    if (!host) return;
    this.loaded = false;
    const loading = document.getElementById('bl-stage-loading');
    if (loading) loading.classList.remove('is-hidden');
    const f = document.createElement('iframe');
    f.id = 'bl-preview-iframe';
    f.className = 'bl-iframe';
    f.title = 'Превью приватной заглушки';
    f.setAttribute('scrolling', 'no');
    // Относительный путь: работает и в Electron (file://), и по http.
    f.src = `widgets/blur/index.html?preview=1&cb=${Date.now()}`;
    f.onload = () => {
      if (this.iframe !== f) return;
      this.loaded = true;
      const l = document.getElementById('bl-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.scale();
      this.store.broadcastAction('BLUR_REQUEST_STATE', {});
    };
    f.onerror = () => {
      if (this.iframe !== f) return;
      const l = document.getElementById('bl-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.toast.error('Не удалось загрузить превью виджета.');
    };
    host.appendChild(f);
    this.iframe = f;
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.loaded) {
        const l = document.getElementById('bl-stage-loading');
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
    document.querySelectorAll('iframe#bl-preview-iframe').forEach(f => f.remove());
    this.loaded = false;
  }

  scale() {
    const stage = document.getElementById('bl-stage');
    const inner = document.getElementById('bl-stage-inner');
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
    // Инвертированная семантика: включено = экран закрыт. Никакого off-скрима.
    const covered = live ? live.enabled : blurEnabled(blurOf(state));
    const stage = document.getElementById('bl-stage');
    if (stage) stage.classList.toggle('is-covered', covered);
    const loading = document.getElementById('bl-stage-loading');
    if (loading && this.loaded) loading.classList.add('is-hidden');
    const chip = document.getElementById('bl-hud-state');
    setText('bl-hud-state', covered ? 'ПРИВАТ ВКЛ' : 'ЭФИР ОТКРЫТ');
    if (chip) chip.classList.toggle('is-live', covered);
    this.scale();
  }
}