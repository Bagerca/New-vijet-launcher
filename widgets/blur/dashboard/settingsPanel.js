/* ФАЙЛ: widgets/blur/dashboard/settingsPanel.js — v1 (тексты, цвет, пресеты, сброс, чипы команд) */
import { copyText } from '../../../js/utils/clipboard.js';
import {
  ic, PRESETS, BRAND_ACCENT, TITLE_MAX, SUB_MAX,
  normalizeHex, blurOf, blurTitle, blurSubtitle, setText
} from './constants.js';

export class SettingsPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.chipTimers = new Map();
  }

  mount() { console.log('[BlurDash:settings] смонтирован'); }

  unmount() {
    for (const t of this.chipTimers.values()) clearTimeout(t);
    this.chipTimers.clear();
  }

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
      return true;
    }
    if (key === 'subtitle') {
      this._set({ subtitle: t.value.slice(0, SUB_MAX) });
      return true;
    }
    if (key === 'accentColor' && t.type === 'color') {
      setText('bl-color-hex', t.value);
      this._set({ accentColor: t.value });
      return true;
    }
    return false;
  }

  onChange() { return false; } // всё применяется на input

  brand() {
    if (this._set({ accentColor: BRAND_ACCENT })) this.toast.info('Цвет возвращён к фирменному.');
  }

  preset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    if (this._set({ accentColor: p.color })) this.toast.success(`Цвет «${p.label}» применён.`);
  }

  reset() {
    try {
      this.store.resetWidgetToDefaults('blur');
      this.toast.success('Настройки заглушки сброшены.');
    } catch (e) {
      console.error('[BlurDash:settings] Сброс не удался:', e);
      this.toast.error('Сброс не удался.');
    }
  }

  async copyChip(chip, text) {
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    const iconEl = chip.querySelector('.bl-chip-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    chip.classList.add('is-copied');
    const old = this.chipTimers.get(chip);
    if (old) clearTimeout(old);
    this.chipTimers.set(chip, setTimeout(() => {
      this.chipTimers.delete(chip);
      if (!chip.isConnected) return;
      chip.classList.remove('is-copied');
      const el = chip.querySelector('.bl-chip-ic');
      if (el) el.innerHTML = ic('copy');
    }, 1400));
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

    this.root.querySelectorAll('[data-bl-act="preset"]').forEach(btn => {
      const p = PRESETS.find(x => x.id === btn.getAttribute('data-arg'));
      const on = Boolean(p) && p.color.toLowerCase() === accent;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
}