/* ФАЙЛ: widgets/tts/dashboard/stage.js — v1 (стенд 1920×1080: мок сцены + iframe настоящего виджета) */
import { WIDGET_W, WIDGET_H, ttsOf, ttsEnabled, setText } from './constants.js';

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
    const stage = document.getElementById('tt-stage');
    this.resizeObs = new ResizeObserver(() => this.scale());
    if (stage) this.resizeObs.observe(stage);
    this.createIframe();
    console.log('[TTSDash:stage] смонтирован');
  }

  unmount() {
    if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
    this.destroyIframe();
  }

  refresh() { this.destroyIframe(); this.createIframe(); }

  createIframe() {
    if (this.iframe) return;
    const host = document.getElementById('tt-frame-host');
    if (!host) return;
    this.loaded = false;
    const loading = document.getElementById('tt-stage-loading');
    if (loading) loading.classList.remove('is-hidden');
    const f = document.createElement('iframe');
    f.id = 'tt-preview-iframe';
    f.className = 'tt-iframe';
    f.title = 'Превью озвучки чата';
    f.setAttribute('scrolling', 'no');
    f.src = `widgets/tts/index.html?preview=1&cb=${Date.now()}`;
    f.onload = () => {
      if (this.iframe !== f) return;
      this.loaded = true;
      const l = document.getElementById('tt-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.scale();
      this.store.broadcastAction('TTS_REQUEST_STATE', {});
    };
    f.onerror = () => {
      if (this.iframe !== f) return;
      const l = document.getElementById('tt-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.toast.error('Не удалось загрузить превью виджета.');
    };
    host.appendChild(f);
    this.iframe = f;
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.loaded) {
        const l = document.getElementById('tt-stage-loading');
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
    document.querySelectorAll('iframe#tt-preview-iframe').forEach(f => f.remove());
    this.loaded = false;
  }

  scale() {
    const stage = document.getElementById('tt-stage');
    const inner = document.getElementById('tt-stage-inner');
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
    const enabled = ttsEnabled(ttsOf(state));
    const playing = Boolean(live && live.playing);
    const queue = live ? live.queue : 0;
    const stage = document.getElementById('tt-stage');
    if (stage) {
      stage.classList.toggle('is-off', !enabled);
      stage.classList.toggle('is-live', enabled && playing);
    }
    const off = document.getElementById('tt-stage-off');
    if (off) off.classList.toggle('is-hidden', enabled);
    const loading = document.getElementById('tt-stage-loading');
    if (loading && this.loaded) loading.classList.add('is-hidden');
    setText('tt-hud-voice', `ГОЛОС: ${live && live.voiceName ? live.voiceName : '—'}`);
    setText('tt-hud-queue', `ОЧЕРЕДЬ: ${queue}`);
    const chip = document.getElementById('tt-hud-queue');
    if (chip) chip.classList.toggle('is-warn', queue > 0);
    const voiceChip = document.getElementById('tt-hud-voice');
    if (voiceChip) voiceChip.classList.toggle('is-live', playing);
    this.scale();
  }
}