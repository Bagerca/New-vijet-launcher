// widgets/shared/dashboardKit/stage.js
/* ФАЙЛ: widgets/shared/dashboardKit/stage.js — v3
* Универсальный стенд widget/scene + ДИНАМИЧЕСКОЕ пустое состояние.
*
* НОВОЕ В v3 (аддитивно, вызовы v2 не меняются):
*   evaluate(visible, offOverride?) — второй необязательный аргумент позволяет
*   виджету подменять заголовок/подзаголовок пустого состояния и прятать кнопку
*   «Показать на экране». Нужно ротатору соцсетей: у него ДВА разных пустых
*   состояния («Ротатор скрыт» и «Нет активных соцсетей»).
*   Медиа вызывает evaluate(bool) — поведение прежнее.
*
* СОХРАНЕНО: кэш размера, режимы widget/scene, таймаут загрузки, requestAction.
*/
import { icons } from '../../../js/utils/icons.js';

const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LOAD_TIMEOUT = 6000;

export function stageHtml(cfg) {
  const mode = cfg.mode === 'scene' ? 'scene' : 'widget';
  const style = `--dk-ratio:${cfg.ratio || '16 / 9'};--dk-max:${Number(cfg.maxHeight) || 360}px;--dk-min:${Number(cfg.minHeight) || 220}px;`;
  const off = cfg.off === false ? '' : `
<div class="dk-stage-off is-hidden" id="dk-stage-off">
<div class="dk-stage-off-icon">${ic('noSignal')}</div>
<div class="dk-stage-off-title">${esc(cfg.off?.title || 'Виджет скрыт')}</div>
<div class="dk-stage-off-sub">${esc(cfg.off?.sub || 'Виджет работает, но не показывается на стриме.')}</div>
<button class="dk-btn dk-btn-primary" type="button" data-dk-act="stage-show">${ic('power')} <span data-dk-off-label>${esc(cfg.off?.showLabel || 'Показать на экране')}</span></button>
</div>`;
  const body = mode === 'scene'
    ? `<div class="dk-stage-inner" id="dk-stage-inner">${cfg.mockHtml ? `<div class="dk-stage-mock">${cfg.mockHtml}</div>` : ''}<div class="dk-frame-host" id="dk-stage-frame"></div></div>`
    : `<div class="dk-stage-frame" id="dk-stage-frame"></div>`;
  return `
<div class="dk-stage" id="dk-stage" data-mode="${mode}" style="${style}">
${body}
<div class="dk-stage-loading" id="dk-stage-loading"><div class="dk-spinner"></div><span>Загружаю виджет…</span></div>
${off}
${cfg.hudHtml ? `<div class="dk-stage-hud">${cfg.hudHtml}</div>` : ''}
</div>`;
}

export class DashboardStage {
  constructor({ store, toast, cfg }) {
    this.store = store;
    this.toast = toast;
    this.cfg = cfg || {};
    this.mode = this.cfg.mode === 'scene' ? 'scene' : 'widget';
    this.root = null;
    this.iframe = null;
    this.loaded = false;
    this.resizeObs = null;
    this.loadTimer = null;
    this._click = null;
    this._sw = null;
    this._sh = null;
    this._target = null;
  }

  mount(root) {
    this.root = root;
    this._click = (e) => {
      const btn = e.target.closest('[data-dk-act="stage-show"]');
      if (!btn || btn.disabled || btn.hidden) return;
      e.preventDefault();
      try { if (this.cfg.onShow) this.cfg.onShow(); }
      catch (err) {
        console.error('[Kit:stage] onShow:', err);
        this.toast?.error('Настройка не сохранилась.');
      }
    };
    root.addEventListener('click', this._click);
    const stage = document.getElementById('dk-stage');
    this.resizeObs = new ResizeObserver(() => this.scale());
    if (stage) this.resizeObs.observe(stage);
    this.createIframe();
    console.log(`[Kit:stage] смонтирован (${this.mode})`, this.cfg.id || '');
  }

  unmount() {
    if (this.root && this._click) this.root.removeEventListener('click', this._click);
    if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
    this.destroyIframe();
    this.root = null;
  }

  refresh() { this.destroyIframe(); this.createIframe(); }

  createIframe() {
    if (this.iframe) return;
    const frame = document.getElementById('dk-stage-frame');
    if (!frame) return;
    this.loaded = false;
    const loading = document.getElementById('dk-stage-loading');
    if (loading) loading.classList.remove('is-hidden');
    const f = document.createElement('iframe');
    f.id = 'dk-preview-iframe';
    f.className = 'dk-iframe';
    f.title = `Превью: ${this.cfg.title || this.cfg.id || 'виджет'}`;
    f.setAttribute('scrolling', 'no');
    f.src = `${this.cfg.src}?preview=1&cb=${Date.now()}`;
    f.onload = () => {
      if (this.iframe !== f) return;
      this.loaded = true;
      const l = document.getElementById('dk-stage-loading');
      if (l) l.classList.add('is-hidden');
      this.scale();
      if (this.cfg.requestAction) {
        try { this.store.broadcastAction(this.cfg.requestAction, {}); } catch (e) { /* шина могла отвалиться */ }
      }
    };
    f.onerror = () => {
      if (this.iframe !== f) return;
      const l = document.getElementById('dk-stage-loading');
      if (l) l.classList.add('is-hidden');
      console.error('[Kit:stage] превью не загрузилось:', this.cfg.src);
      this.toast?.error('Не удалось загрузить превью виджета.');
    };
    frame.appendChild(f);
    this.iframe = f;
    clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => {
      if (!this.loaded) {
        const l = document.getElementById('dk-stage-loading');
        if (l) l.classList.add('is-hidden');
      }
    }, LOAD_TIMEOUT);
    this.scale();
  }

  destroyIframe() {
    clearTimeout(this.loadTimer);
    this.loadTimer = null;
    if (this.iframe) {
      const f = this.iframe;
      this.iframe = null;
      try { f.src = 'about:blank'; } catch (e) { /* уже закрыт */ }
      f.remove();
    }
    document.querySelectorAll('iframe#dk-preview-iframe').forEach(f => f.remove());
    this.loaded = false;
    this._sw = null;
    this._sh = null;
    this._target = null;
  }

  scale() {
    const stage = document.getElementById('dk-stage');
    if (!stage) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w <= 0 || h <= 0) return;
    const target = this.mode === 'scene' ? document.getElementById('dk-stage-inner') : this.iframe;
    if (!target) return;
    if (this._sw === w && this._sh === h && this._target === target) return;
    this._sw = w; this._sh = h; this._target = target;
    const W = Number(this.cfg.width) || 1920;
    const H = Number(this.cfg.height) || 1080;
    const s = Math.min(w / W, h / H) * (Number(this.cfg.fit) || (this.mode === 'scene' ? 0.97 : 0.92));
    target.style.width = `${W}px`;
    target.style.height = `${H}px`;
    target.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
  }

  /**
   * @param {boolean} visible — виджет сейчас на экране
   * @param {object} [offOverride] — { title, sub, showLabel, canShow } для пустого состояния
   */
  evaluate(visible, offOverride) {
    const stage = document.getElementById('dk-stage');
    if (stage) stage.classList.toggle('is-off', !visible);
    const off = document.getElementById('dk-stage-off');
    if (off) {
      off.classList.toggle('is-hidden', Boolean(visible));
      if (offOverride && typeof offOverride === 'object') this._applyOff(off, offOverride);
    }
    const loading = document.getElementById('dk-stage-loading');
    if (loading && this.loaded) loading.classList.add('is-hidden');
    this.scale();
  }

  _applyOff(off, o) {
    try {
      const title = off.querySelector('.dk-stage-off-title');
      if (title && typeof o.title === 'string' && title.textContent !== o.title) title.textContent = o.title;
      const sub = off.querySelector('.dk-stage-off-sub');
      if (sub && typeof o.sub === 'string' && sub.textContent !== o.sub) sub.textContent = o.sub;
      const btn = off.querySelector('[data-dk-act="stage-show"]');
      if (btn) {
        btn.hidden = o.canShow === false;
        const label = btn.querySelector('[data-dk-off-label]');
        if (label && typeof o.showLabel === 'string' && label.textContent !== o.showLabel) label.textContent = o.showLabel;
      }
    } catch (e) {
      console.warn('[Kit:stage] offOverride не применён:', e);
    }
  }
}