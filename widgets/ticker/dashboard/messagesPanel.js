// ФАЙЛ: widgets/ticker/dashboard/messagesPanel.js
/* ФАЙЛ: widgets/ticker/dashboard/messagesPanel.js — v3
*
* Лента: строка = ТЕГ + ТЕКСТ. Разметка <span class='t-highlight'> собирается
* в joinMessage, поэтому в полях ввода человек видит человеческий текст.
*
* ФИКС v3 — ЗАДВОЕНИЕ СТРОК. Раньше шаблон рендерил строки сам, а контроллер
* создавал свои поверх: в списке оказывались две строки с номером 01 при
* счётчике 1. Теперь шаблон отдаёт пустой контейнер, список целиком наш.
*
* Пока фокус внутри списка, структура не пересобирается — иначе очистка
* обоих полей удаляла бы строку прямо во время набора.
*/
import {
  ic, tickerOf, parseMessages, splitMessage, joinMessage, setText,
  STANDARD_FEED, TAG_MAX, TEXT_MAX
} from './constants.js';

export class MessagesPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.rows = new Map();
    this.inputHandler = null;
    this.clickHandler = null;
    this.changeHandler = null;
    this.keyHandler = null;
    this.panel = null;
  }

  mount() {
    this.panel = this.root.querySelector('.tk-feed-panel');
    this.inputHandler = (e) => this._onInput(e);
    this.clickHandler = (e) => this._onClick(e);
    this.changeHandler = (e) => this._onChange(e);
    this.keyHandler = (e) => {
      if (e.key === 'Enter' && e.target && (e.target.id === 'tk-add-text' || e.target.id === 'tk-add-tag')) {
        e.preventDefault();
        this._add();
      }
    };
    if (this.panel) {
      this.panel.addEventListener('input', this.inputHandler);
      this.panel.addEventListener('click', this.clickHandler);
      this.panel.addEventListener('change', this.changeHandler);
      this.panel.addEventListener('keydown', this.keyHandler);
    }
    console.log('[TickerDash:messages] смонтирован (тег + текст, список принадлежит контроллеру)');
  }

  unmount() {
    if (this.panel) {
      if (this.inputHandler) this.panel.removeEventListener('input', this.inputHandler);
      if (this.clickHandler) this.panel.removeEventListener('click', this.clickHandler);
      if (this.changeHandler) this.panel.removeEventListener('change', this.changeHandler);
      if (this.keyHandler) this.panel.removeEventListener('keydown', this.keyHandler);
    }
    this.panel = null;
    this.rows.clear();
  }

  _list() { return parseMessages(tickerOf(this.store.getState()).messages); }

  _write(list) {
    try {
      this.store.updateConfig({ widgets: { ticker: { messages: list.join('\n') } } });
      return true;
    } catch (e) {
      console.error('[TickerDash:messages] Лента не сохранилась:', e);
      this.toast.error('Лента не сохранилась.');
      return false;
    }
  }

  _rowIndex(el) {
    const row = el && el.closest ? el.closest('.tk-msg-row') : null;
    return row ? Number(row.dataset.idx) : -1;
  }

  _onInput(e) {
    const t = e.target;
    if (!t.classList) return;
    const isTag = t.classList.contains('tk-msg-tag');
    const isText = t.classList.contains('tk-msg-text');
    if (!isTag && !isText) return;
    const row = t.closest('.tk-msg-row');
    if (!row) return;
    const idx = Number(row.dataset.idx);
    const list = this._list();
    if (idx < 0 || idx >= list.length) return;
    const tagEl = row.querySelector('.tk-msg-tag');
    const textEl = row.querySelector('.tk-msg-text');
    list[idx] = joinMessage(tagEl ? tagEl.value : '', textEl ? textEl.value : '');
    this._write(list);
  }

  /** После ухода фокуса пересобираем список: пустые строки исчезают, номера выравниваются. */
  _onChange(e) {
    const t = e.target;
    if (!t.classList) return;
    if (!t.classList.contains('tk-msg-tag') && !t.classList.contains('tk-msg-text')) return;
    setTimeout(() => this.render(this.store.getState()), 0);
  }

  _onClick(e) {
    const t = e.target;
    if (t.closest('#tk-add-btn')) { e.preventDefault(); this._add(); return; }
    if (t.closest('#tk-feed-standard')) { e.preventDefault(); this._fillStandard(); return; }
    const idx = this._rowIndex(t);
    if (idx < 0) return;
    const list = this._list();
    if (idx >= list.length) return;

    if (t.closest('.tk-msg-show')) {
      e.preventDefault();
      const c = tickerOf(this.store.getState());
      this.store.broadcastAction('TICKER_CUSTOM', {
        msg: list[idx],
        badge: String(c.badgeText ?? 'ИНФО'),
        color: c.accentColor || '#00ff66'
      });
      this.toast.success('Строка отправлена поверх очереди.');
      return;
    }
    if (t.closest('.tk-msg-up')) {
      e.preventDefault();
      if (idx === 0) return;
      const [item] = list.splice(idx, 1);
      list.splice(idx - 1, 0, item);
      this._write(list);
      return;
    }
    if (t.closest('.tk-msg-down')) {
      e.preventDefault();
      if (idx >= list.length - 1) return;
      const [item] = list.splice(idx, 1);
      list.splice(idx + 1, 0, item);
      this._write(list);
      return;
    }
    if (t.closest('.tk-msg-del')) {
      e.preventDefault();
      list.splice(idx, 1);
      this._write(list);
      this.toast.info('Строка удалена из ленты.');
    }
  }

  _add() {
    const tag = document.getElementById('tk-add-tag');
    const text = document.getElementById('tk-add-text');
    const line = joinMessage(tag ? tag.value : '', text ? text.value : '');
    if (!line) { this.toast.info('Введите тег или текст новости.'); return; }
    const list = this._list();
    list.push(line);
    if (!this._write(list)) return;
    if (tag) tag.value = '';
    if (text) { text.value = ''; text.focus(); }
    this.toast.success('Строка добавлена в ленту.');
  }

  /** Кладёт в ленту все новости пака, которых ещё нет. Существующие не трогает. */
  _fillStandard() {
    const list = this._list();
    const have = new Set(list.map(m => {
      const p = splitMessage(m);
      return `${p.tag}|${p.text}`.toLowerCase();
    }));
    let added = 0;
    STANDARD_FEED.forEach(raw => {
      const p = splitMessage(raw);
      const key = `${p.tag}|${p.text}`.toLowerCase();
      if (have.has(key)) return;
      have.add(key);
      list.push(raw);
      added++;
    });
    if (!added) { this.toast.info('Все стандартные новости уже в ленте.'); return; }
    if (this._write(list)) this.toast.success(`Добавлено новостей: ${added}. В ленте ${list.length}.`);
  }

  _makeRow() {
    const el = document.createElement('div');
    el.className = 'tk-msg-row';
    el.innerHTML = `
<span class="tk-msg-num"></span>
<input type="text" class="tk-msg-tag" maxlength="${TAG_MAX}" placeholder="ТЕГ" aria-label="Тег новости">
<input type="text" class="tk-msg-text" maxlength="${TEXT_MAX}" placeholder="Текст новости" aria-label="Текст новости">
<span class="tk-msg-acts">
<button class="tk-mini-btn tk-msg-show" type="button" title="Показать сейчас поверх очереди" aria-label="Показать сейчас">${ic('play')}</button>
<button class="tk-mini-btn tk-msg-up" type="button" title="Выше в очереди" aria-label="Выше в очереди">${ic('chevronUp')}</button>
<button class="tk-mini-btn tk-msg-down" type="button" title="Ниже в очереди" aria-label="Ниже в очереди">${ic('chevronDown')}</button>
<button class="tk-mini-btn is-danger tk-msg-del" type="button" title="Удалить строку" aria-label="Удалить строку">${ic('trash')}</button>
</span>`;
    return el;
  }

  _fillRow(el, msg, index, total) {
    el.dataset.idx = String(index);
    const num = el.querySelector('.tk-msg-num');
    const label = String(index + 1).padStart(2, '0');
    if (num && num.textContent !== label) num.textContent = label;
    const parts = splitMessage(msg);
    const tag = el.querySelector('.tk-msg-tag');
    if (tag && document.activeElement !== tag && tag.value !== parts.tag) tag.value = parts.tag;
    const text = el.querySelector('.tk-msg-text');
    if (text && document.activeElement !== text && text.value !== parts.text) text.value = parts.text;
    if (text) text.title = parts.text;
    const up = el.querySelector('.tk-msg-up');
    const down = el.querySelector('.tk-msg-down');
    if (up) up.disabled = index === 0;
    if (down) down.disabled = index >= total - 1;
  }

  render(state) {
    const listEl = document.getElementById('tk-feed-list');
    if (!listEl) return;
    const list = parseMessages(tickerOf(state).messages);
    setText('tk-feed-count', list.length);
    const empty = document.getElementById('tk-feed-empty');
    if (empty) empty.classList.toggle('is-hidden', list.length > 0);

    // Пока пользователь печатает — не трогаем структуру списка.
    if (listEl.contains(document.activeElement)) {
      for (const [i, el] of this.rows) {
        if (list[i] !== undefined) this._fillRow(el, list[i], i, list.length);
      }
      return;
    }

    const seen = new Set();
    let cursor = listEl.firstElementChild;
    list.forEach((msg, i) => {
      seen.add(i);
      let el = this.rows.get(i);
      if (!el || !el.isConnected) { el = this._makeRow(); this.rows.set(i, el); }
      this._fillRow(el, msg, i, list.length);
      if (el === cursor) cursor = cursor.nextElementSibling;
      else listEl.insertBefore(el, cursor);
    });
    for (const [i, el] of this.rows) {
      if (!seen.has(i)) { el.remove(); this.rows.delete(i); }
    }
    // Страховка от «сирот» из прошлых версий шаблона.
    Array.from(listEl.children).forEach(node => {
      if (!this.rows.has(Number(node.dataset.idx))) node.remove();
    });
  }
}