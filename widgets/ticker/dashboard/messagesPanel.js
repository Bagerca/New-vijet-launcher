/* ФАЙЛ: widgets/ticker/dashboard/messagesPanel.js — v1.1 (целостность: восстановлен escape переноса строки при добавлении в ленту) */
import { ic, esc, tickerOf, parseMessages, setText } from './constants.js';

export class MessagesPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.inputHandler = null;
    this.clickHandler = null;
    this.keyHandler = null;
    this._sig = '';
  }

  mount() {
    this.inputHandler = (e) => this._onInput(e);
    this.clickHandler = (e) => this._onClick(e);
    this.keyHandler = (e) => {
      if (e.key === 'Enter' && e.target && e.target.id === 'tk-add-input') {
        e.preventDefault();
        this._add();
      }
    };
    this.root.addEventListener('input', this.inputHandler);
    this.root.addEventListener('click', this.clickHandler);
    this.root.addEventListener('keydown', this.keyHandler);
    console.log('[TickerDash:messages] смонтирован');
  }

  unmount() {
    if (this.inputHandler) this.root.removeEventListener('input', this.inputHandler);
    if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
    if (this.keyHandler) this.root.removeEventListener('keydown', this.keyHandler);
  }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { ticker: patch } }); return true; }
    catch (e) {
      console.error('[TickerDash:messages] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  _onInput(e) {
    const t = e.target;
    if (t.id === 'tk-messages') this._set({ messages: t.value });
  }

  _onClick(e) {
    const t = e.target;
    if (t.closest('#tk-add-btn')) { e.preventDefault(); this._add(); return; }
    const show = t.closest('.tk-msg-show');
    if (show) {
      e.preventDefault();
      const idx = Number(show.getAttribute('data-idx'));
      const c = tickerOf(this.store.getState());
      const list = parseMessages(c.messages);
      const msg = list[idx];
      if (!msg) return;
      this.store.broadcastAction('TICKER_CUSTOM', { msg, badge: String(c.badgeText ?? 'ИНФО'), color: c.accentColor || '#00ff66' });
      this.toast.success('Строка отправлена поверх очереди.');
    }
  }

  _add() {
    const input = document.getElementById('tk-add-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) { this.toast.info('Введите текст строки.'); return; }
    const safe = esc(text);
    const c = tickerOf(this.store.getState());
    const cur = String(c.messages ?? '');
    if (this._set({ messages: cur + (cur ? '\n' : '') + safe })) {
      input.value = '';
      this.toast.success('Строка добавлена в ленту.');
    }
  }

  render(state) {
    const c = tickerOf(state);
    const messages = String(c.messages ?? '');
    const list = parseMessages(messages);
    setText('tk-msg-count', list.length);
    const empty = document.getElementById('tk-msg-empty');
    if (empty) empty.classList.toggle('is-hidden', list.length > 0);
    const ta = document.getElementById('tk-messages');
    if (ta && document.activeElement !== ta && ta.value !== messages) ta.value = messages;

    const sig = JSON.stringify(list);
    if (sig === this._sig) return;
    this._sig = sig;

    const listEl = document.getElementById('tk-msg-list');
    if (!listEl) return;
    listEl.innerHTML = list.map((m, i) => `
      <div class="tk-msg-row" data-idx="${i}">
        <span class="tk-msg-num">${String(i + 1).padStart(2, '0')}</span>
        <span class="tk-msg-text">${esc(m.replace(/<[^>]*>/g, ''))}</span>
        <button class="tk-mini-btn tk-msg-show" type="button" data-idx="${i}" title="Показать сейчас поверх очереди">${ic('play')}</button>
      </div>`).join('');
  }
}