// ФАЙЛ: widgets/chat/dashboard/controls.js
/* ФАЙЛ: widgets/chat/dashboard/controls.js — v4 (без акцента и скинов)
*
* НОВОЕ В v4: синхронизация блока акцента удалена вместе с его разметкой;
* сегмент accentMode больше не синхронизируется. Палитра бабла и режим ширины
* остаются. randomize по-прежнему меняет скин/геометрию конфига (невидимые
* ползунки не мешают записи значений).
*/
import { normalizeChatConfig, CHAT_LIMITS, clamp, toInt } from '../config.js';
import { listSkins, getSkin } from '../skins.js';
import { copyText } from '../../../js/utils/clipboard.js';
import { paintRange } from '../../../js/utils/rangeFill.js';
import { setText, unitFor, COLORS } from './constants.js';

export class ControlsController {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
  }

  _conf() { return normalizeChatConfig(this.store.getState().config.widgets.chat); }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { chat: patch } }); }
    catch (e) {
      console.error('[ChatDash:controls] Настройка не сохранилась:', e);
      this.toast.error('Настройка не сохранилась.');
    }
  }

  mount() { console.log('[ChatDash:controls] смонтирован'); }
  unmount() { /* собственных таймеров и слушателей нет */ }

  onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-cd-key')) return false;
    const key = t.getAttribute('data-cd-key');
    const type = t.getAttribute('data-cd-type') || 'string';
    if (type === 'number') {
      const [min, max] = CHAT_LIMITS[key] || [0, 100];
      const value = clamp(toInt(t.value, min), min, max);
      paintRange(t);
      const lbl = this.root.querySelector(`[data-cd-val="${key}"]`);
      if (lbl) lbl.textContent = `${value}${unitFor(key)}`;
      this._set({ [key]: value });
      return true;
    }
    if (t.type === 'color') { this._set({ [key]: t.value }); return true; }
    if (t.tagName === 'TEXTAREA' || t.type === 'text') { this._set({ [key]: t.value }); return true; }
    return false;
  }

  onChange(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-cd-key')) return false;
    const key = t.getAttribute('data-cd-key');
    if (t.type === 'checkbox') { this._set({ [key]: t.checked }); return true; }
    if (t.tagName === 'SELECT') { this._set({ [key]: t.value }); return true; }
    return false;
  }

  setSegment(key, value) {
    this._set({ [key]: value });
    this.root.querySelectorAll(`[data-cd-set="${key}"]`).forEach(b => {
      const on = b.getAttribute('data-cd-value') === value;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  randomize() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const skin = pick(listSkins()).id;
    this._set({
      skin,
      accentMode: Math.random() > 0.5 ? 'user' : 'fixed',
      accentColor: pick(COLORS),
      radius: 6 + Math.floor(Math.random() * 24),
      padding: 10 + Math.floor(Math.random() * 12),
      avatarScale: 100 + Math.floor(Math.random() * 80),
      nickSize: 14 + Math.floor(Math.random() * 6),
      borderWidth: Math.floor(Math.random() * 3),
      shadow: 35 + Math.floor(Math.random() * 60),
      blur: 6 + Math.floor(Math.random() * 26),
      animation: pick(['rise', 'fade', 'slide', 'pop'])
    });
    this.toast.success(`Случайный стиль: ${getSkin(skin).title}.`);
  }

  async exportJson() {
    const ok = await copyText(JSON.stringify(this._conf(), null, 2));
    if (ok) this.toast.success('JSON настроек чата скопирован.');
    else this.toast.error('Не удалось скопировать.');
  }

  sync(c) {
    this.root.querySelectorAll('[data-cd-key]').forEach(el => {
      const key = el.getAttribute('data-cd-key');
      const v = c[key];
      if (v === undefined) return;
      const focused = document.activeElement === el;
      if (el.type === 'checkbox') {
        if (!focused && el.checked !== Boolean(v)) el.checked = Boolean(v);
        return;
      }
      if (el.type === 'range') {
        if (!focused && el.value !== String(v)) el.value = String(v);
        paintRange(el);
        const lbl = this.root.querySelector(`[data-cd-val="${key}"]`);
        if (lbl) {
          const next = `${v}${unitFor(key)}`;
          if (lbl.textContent !== next) lbl.textContent = next;
        }
        return;
      }
      if (!focused && el.value !== String(v)) el.value = String(v);
    });
    ['animation', 'direction', 'replyStyle', 'badgeStyle', 'widthMode'].forEach(key => {
      this.root.querySelectorAll(`[data-cd-set="${key}"]`).forEach(b => {
        const on = b.getAttribute('data-cd-value') === c[key];
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
    const skin = getSkin(c.skin);
    this.root.querySelectorAll('[data-cd-bg-row]').forEach(r => r.classList.toggle('is-disabled', !skin.usesBg));
    this.root.querySelectorAll('[data-cd-key="bgColor"], [data-cd-key="textColor"], [data-cd-key="bgOpacity"]').forEach(el => { el.disabled = !skin.usesBg; });
    setText('cd-bg-hex', c.bgColor);
    setText('cd-text-hex', c.textColor);
    setText('cd-palette-note', skin.usesBg
      ? 'Скин использует ваши цвета фона и текста.'
      : `Скин «${skin.title}» задаёт собственную палитру — цвета фона и текста отключены.`);
  }
}