/* ФАЙЛ: widgets/media/dashboard/controls.js — v5 (левая панель: реакция, оформление, сброс с подтверждением) */
import { youTubeId, mediaLookup } from './library.js';
import { ARM_MS, setText } from './constants.js';

export class ControlsController {
  constructor({ root, store, toast }) {
    this.root = root; this.store = store; this.toast = toast;
    this.inputHandler = null; this.changeHandler = null; this.clickHandler = null; this.keyHandler = null;
    this._lastSig = ''; this.resetArmed = false; this.resetTimer = null;
  }
  mount() {
    this.inputHandler = (e) => this._onInput(e);
    this.changeHandler = (e) => this._onChange(e);
    this.clickHandler = (e) => this._onClick(e);
    this.keyHandler = (e) => { if (e.key === 'Enter' && e.target && e.target.id === 'md-yt-input') { e.preventDefault(); this._applyLink(); } };
    this.root.addEventListener('input', this.inputHandler);
    this.root.addEventListener('change', this.changeHandler);
    this.root.addEventListener('click', this.clickHandler);
    this.root.addEventListener('keydown', this.keyHandler);
  }
  unmount() {
    this.root.removeEventListener('input', this.inputHandler);
    this.root.removeEventListener('change', this.changeHandler);
    this.root.removeEventListener('click', this.clickHandler);
    this.root.removeEventListener('keydown', this.keyHandler);
    if (this.resetTimer) clearTimeout(this.resetTimer);
  }
  _set(patch) {
    try { this.store.updateConfig({ widgets: { media: patch } }); }
    catch (e) { console.error('[MediaControls] не сохранилось:', e); this.toast.error('Настройка не сохранилась.'); }
  }
  _disarmReset() {
    this.resetArmed = false;
    if (this.resetTimer) { clearTimeout(this.resetTimer); this.resetTimer = null; }
    const b = document.getElementById('md-reset');
    if (b) { b.classList.remove('is-armed'); b.innerHTML = b.dataset.label || b.innerHTML; }
  }
  _onInput(e) {
    const t = e.target;
    if (t.id === 'md-yt-input') { this._previewLink(t.value); return; }
    if (!t.hasAttribute || !t.hasAttribute('data-md-key')) return;
    const key = t.getAttribute('data-md-key');
    if (t.type === 'color') { setText('md-color-hex', t.value); this._set({ [key]: t.value }); }
    else if (t.type === 'text') {
      this._set({ [key]: t.value });
      if (key === 'badgeText') setText('md-badge-count', `${t.value.length}/40`);
    }
  }
  _onChange(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-md-key') || t.type !== 'checkbox') return;
    this._set({ [t.getAttribute('data-md-key')]: t.checked });
  }
  _onClick(e) {
    const t = e.target;
    if (t.closest('#md-yt-apply')) { e.preventDefault(); this._applyLink(); return; }
    if (t.closest('#md-yt-clear')) {
      e.preventDefault();
      const input = document.getElementById('md-yt-input'); if (input) input.value = '';
      this._set({ ytLink: '' }); this._previewLink('');
      this.toast.info('Ссылка убрана — показываем выбранное из библиотеки.');
      return;
    }
    const reset = t.closest('#md-reset');
    if (reset) {
      e.preventDefault();
      if (!this.resetArmed) {
        this.resetArmed = true;
        reset.dataset.label = reset.innerHTML;
        reset.classList.add('is-armed');
        reset.textContent = 'Точно сбросить? Нажмите ещё раз';
        this.toast.info('Сброс настроек — подтвердите повторным нажатием. Свои карточки не удаляются.');
        this.resetTimer = setTimeout(() => this._disarmReset(), ARM_MS);
        return;
      }
      this._disarmReset();
      const input = document.getElementById('md-yt-input'); if (input) input.value = '';
      this.store.resetWidgetToDefaults('media');
      this._previewLink('');
      this.toast.success('Настройки карточки сброшены. Свои карточки сохранены.');
    }
  }
  _applyLink() {
    const input = document.getElementById('md-yt-input'); if (!input) return;
    const raw = input.value.trim();
    if (!raw) { this.toast.info('Вставьте ссылку на YouTube.'); return; }
    const id = youTubeId(raw);
    if (!id) { this.toast.error('Не распознал ссылку YouTube.'); return; }
    this._set({ ytLink: raw, isActive: true });
    this.toast.success('Реакция показана на экране.');
  }
  _previewLink(value) {
    const raw = String(value || '').trim();
    const id = youTubeId(raw);
    const wrap = document.getElementById('md-yt-preview');
    const thumb = document.getElementById('md-yt-thumb');
    const idEl = document.getElementById('md-yt-id');
    const note = document.getElementById('md-yt-error');
    const apply = document.getElementById('md-yt-apply');
    if (wrap) wrap.classList.toggle('is-visible', Boolean(raw));
    if (apply) apply.disabled = !id;
    if (thumb) {
      const url = id ? `https://img.youtube.com/vi/${id}/mqdefault.jpg` : '';
      if (thumb.dataset.src !== url) { thumb.dataset.src = url; if (url) { thumb.src = url; thumb.classList.remove('is-broken'); } else { thumb.removeAttribute('src'); thumb.classList.add('is-broken'); } }
    }
    if (idEl) idEl.textContent = id ? `ID: ${id}` : 'Ссылка не распознана';
    if (note) {
      note.classList.toggle('is-error', Boolean(raw) && !id);
      note.textContent = !raw ? 'Ссылка перекрывает библиотеку. Уберёте — вернётся выбранная карточка.' : (id ? 'Готово к показу. Нажмите «В эфир».' : 'Нужна ссылка youtu.be / youtube.com или ID из 11 символов.');
    }
  }
  evaluate(state) {
    const c = state.config.widgets.media || {};
    const link = String(c.ytLink || '').trim();
    const autoColor = c.autoColor === undefined ? true : (c.autoColor === true || String(c.autoColor) === 'true');
    const look = mediaLookup(state);
    const colorRow = document.getElementById('md-color-row');
    if (colorRow) colorRow.classList.toggle('is-disabled', autoColor);
    const colorInput = this.root.querySelector('[data-md-key="accentColor"]');
    if (colorInput) {
      colorInput.disabled = autoColor;
      const shown = autoColor ? look.color : String(c.accentColor || '#ff4d85');
      if (document.activeElement !== colorInput && colorInput.value !== shown) colorInput.value = shown;
    }
    setText('md-color-hex', autoColor ? 'АВТО' : String(c.accentColor || '#ff4d85'));
    this.root.querySelectorAll('[data-md-key]').forEach(input => {
      const key = input.getAttribute('data-md-key');
      const val = c[key];
      if (val === undefined || document.activeElement === input) return;
      if (input.type === 'checkbox') { const ch = val === true || String(val) === 'true'; if (input.checked !== ch) input.checked = ch; }
      else if (input.type === 'text') { if (input.value !== String(val)) input.value = String(val); }
    });
    setText('md-badge-count', `${String(c.badgeText || '').length}/40`);
    const ytInput = document.getElementById('md-yt-input');
    if (ytInput && document.activeElement !== ytInput && ytInput.value !== link) ytInput.value = link;
    const sig = JSON.stringify([link, c.libId, c.isActive]);
    if (sig !== this._lastSig) { this._lastSig = sig; this._previewLink(ytInput ? ytInput.value : link); }
  }
}