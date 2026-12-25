// ФАЙЛ: widgets/blur/dashboard/settingsPanel.js
/* ФАЙЛ: widgets/blur/dashboard/settingsPanel.js — v3 (пресеты удалены: тексты + цвет + фирменный цвет) */
import {
  BRAND_ACCENT, TITLE_MAX, SUB_MAX,
  normalizeHex, blurOf, blurTitle, blurSubtitle, setText
} from './constants.js';

export class SettingsPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
  }

  mount() { console.log('[BlurDash:settings] смонтирован'); }
  unmount() { /* собственных слушателей и таймеров нет */ }

  _set(patch) {
    try {
      this.store.updateConfig({ widgets: { blur: patch } });
      return true;
    } catch (e) {
      console.error('[BlurDash:settings] Настройка не сохранилась:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-bl-key')) return false;
    const key = t.getAttribute('data-bl-key');
    if (key === 'title') {
      this._set({ title: t.value.slice(0, TITLE_MAX) });
      setText('bl-title-count', `${t.value.length}/${TITLE_MAX}`);
      return true;
    }
    if (key === 'subtitle') {
      this._set({ subtitle: t.value.slice(0, SUB_MAX) });
      setText('bl-sub-count', `${t.value.length}/${SUB_MAX}`);
      return true;
    }
    if (key === 'accentColor' && t.type === 'color') {
      setText('bl-color-hex', t.value);
      this._set({ accentColor: t.value });
      return true;
    }
    return false;
  }

  brand() {
    if (this._set({ accentColor: BRAND_ACCENT })) this.toast.info('Цвет возвращён к фирменному.');
  }

  render(state) {
    const c = blurOf(state);
    const title = blurTitle(c);
    const subtitle = blurSubtitle(c);
    const accent = normalizeHex(c.accentColor, BRAND_ACCENT);

    const titleEl = document.getElementById('bl-title');
    if (titleEl && document.activeElement !== titleEl && titleEl.value !== title) titleEl.value = title;
    const subEl = document.getElementById('bl-subtitle');
    if (subEl && document.activeElement !== subEl && subEl.value !== subtitle) subEl.value = subtitle;
    setText('bl-title-count', `${(titleEl ? titleEl.value : title).length}/${TITLE_MAX}`);
    setText('bl-sub-count', `${(subEl ? subEl.value : subtitle).length}/${SUB_MAX}`);

    const color = document.getElementById('bl-color');
    if (color && document.activeElement !== color && color.value !== accent) color.value = accent;
    setText('bl-color-hex', accent);
  }
}