/* ФАЙЛ: widgets/shared/dashboardKit/commands.js — v1 (модалка чат-команд: поиск, копирование, deep-link ?modal=commands) */
import { icons } from '../../../js/utils/icons.js';
import { copyText } from '../../../js/utils/clipboard.js';
import { setHashParams, getHashParams } from '../../../js/utils/hashParams.js';

const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PARAM_VALUE = 'commands';
const COPY_REVERT_MS = 1400;

/**
 * Каталог: [{ cmd, copy, title }]. URL управляет модалкой:
 * открытие/закрытие идёт через хэш (?modal=commands), поэтому «Назад» и Esc работают.
 */
export class CommandsDialog {
  constructor({ toast, widgetId, title, commands }) {
    this.toast = toast;
    this.widgetId = String(widgetId || '');
    this.title = String(title || 'Виджет');
    this.commands = Array.isArray(commands) ? commands.filter(c => c && c.cmd) : [];
    this.root = null;
    this.dialog = null;
    this.filter = '';
    this._timers = new Map();
    this._onClick = null;
    this._onInput = null;
    this._onCancel = null;
  }

  mount(root) {
    this.root = root;
    const dlg = document.createElement('dialog');
    dlg.id = 'dk-cmd-dialog';
    dlg.className = 'modal-dialog dk-cmd-dialog';
    dlg.setAttribute('aria-label', `Команды чата: ${this.title}`);
    dlg.innerHTML = `
<div class="modal-content">
<header class="modal-header">
<h3 class="modal-title">${ic('twitch')} Команды чата — ${esc(this.title)}</h3>
<button class="modal-close" type="button" data-dk-cmd-close aria-label="Закрыть">${ic('close')}</button>
</header>
<div class="modal-body dk-cmd-body">
<div class="dk-cmd-search">${ic('search')}<input type="text" id="dk-cmd-search" placeholder="Поиск команды…" aria-label="Поиск команды"></div>
<div class="dk-cmd-thead"><span>Команда</span><span>Что делает</span><span></span></div>
<div class="dk-cmd-list" id="dk-cmd-list" role="list"></div>
<div class="dk-cmd-empty is-hidden" id="dk-cmd-empty">Ничего не найдено — попробуйте другой запрос.</div>
<p class="dk-cmd-note">${ic('twitch')} Клик по строке копирует команду в буфер. Команды работают для модераторов и стримера канала.</p>
</div>
</div>`;
    root.appendChild(dlg);
    this.dialog = dlg;
    this._renderRows();

    this._onClick = (e) => {
      if (e.target === dlg) { this.closeViaHash(); return; }
      if (e.target.closest('[data-dk-cmd-close]')) { e.preventDefault(); this.closeViaHash(); return; }
      const row = e.target.closest('.dk-cmd-row');
      if (row) { e.preventDefault(); this._copy(row, row.getAttribute('data-copy') || ''); }
    };
    this._onInput = (e) => {
      if (e.target && e.target.id === 'dk-cmd-search') {
        this.filter = e.target.value;
        this._renderRows();
      }
    };
    this._onCancel = (e) => { e.preventDefault(); this.closeViaHash(); };
    dlg.addEventListener('click', this._onClick);
    dlg.addEventListener('input', this._onInput);
    dlg.addEventListener('cancel', this._onCancel);
    console.log(`[Kit:commands] смонтирован (${this.widgetId}), команд: ${this.commands.length}`);
  }

  unmount() {
    for (const t of this._timers.values()) clearTimeout(t);
    this._timers.clear();
    if (this.dialog) {
      try { if (this.dialog.open) this.dialog.close(); } catch (e) {}
      if (this._onClick) this.dialog.removeEventListener('click', this._onClick);
      if (this._onInput) this.dialog.removeEventListener('input', this._onInput);
      if (this._onCancel) this.dialog.removeEventListener('cancel', this._onCancel);
      this.dialog.remove();
    }
    this.dialog = null;
    this.root = null;
  }

  /**唯一的 вход из кнопки шапки: меняем URL, роутер вернёт управление через setParam. */
  openViaHash() {
    setHashParams({ modal: PARAM_VALUE, id: this.widgetId });
  }

  closeViaHash() {
    if (getHashParams().modal === PARAM_VALUE) {
      setHashParams({ modal: null, id: this.widgetId });
    } else {
      this._close();
    }
  }

  /** Вызывается из onParamsChange дашборда (и при mount для deep-link). */
  setParam(params) {
    if (params?.modal === PARAM_VALUE) this._open();
    else this._close();
  }

  _open() {
    if (!this.dialog || this.dialog.open) return;
    try {
      this.filter = '';
      const search = this.dialog.querySelector('#dk-cmd-search');
      if (search) search.value = '';
      this._renderRows();
      this.dialog.showModal();
      const btn = this.root?.querySelector('[data-dk-act="commands"]');
      if (btn) btn.setAttribute('aria-expanded', 'true');
      if (search) search.focus();
      console.log(`[Kit:commands] открыт (${this.widgetId})`);
    } catch (e) {
      console.error('[Kit:commands] showModal упал:', e);
    }
  }

  _close() {
    if (!this.dialog || !this.dialog.open) return;
    try { this.dialog.close(); } catch (e) {}
    const btn = this.root?.querySelector('[data-dk-act="commands"]');
    if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
  }

  _visible() {
    const q = this.filter.trim().toLowerCase();
    if (!q) return this.commands;
    return this.commands.filter(c =>
      `${c.cmd} ${c.copy || ''} ${c.title || ''}`.toLowerCase().includes(q)
    );
  }

  _renderRows() {
    const list = this.dialog?.querySelector('#dk-cmd-list');
    const empty = this.dialog?.querySelector('#dk-cmd-empty');
    if (!list) return;
    const rows = this._visible();
    if (empty) {
      empty.classList.toggle('is-hidden', rows.length > 0);
      empty.textContent = this.commands.length === 0
        ? 'Для этого виджета чат-команд нет.'
        : 'Ничего не найдено — попробуйте другой запрос.';
    }
    list.innerHTML = rows.map(c => `
<button class="dk-cmd-row" type="button" role="listitem" data-copy="${esc(c.copy || c.cmd)}" title="Скопировать: ${esc(c.copy || c.cmd)}">
<code>${esc(c.cmd)}</code>
<span class="dk-cmd-desc">${esc(c.title || '')}</span>
<span class="dk-cmd-ic">${ic('copy')}</span>
</button>`).join('');
  }

  async _copy(row, text) {
    if (!text) return;
    const ok = await copyText(text);
    if (!ok) {
      this.toast?.error(`Не удалось скопировать. Команда: ${text}`);
      return;
    }
    this.toast?.success(`Скопировано: ${text}`);
    row.classList.add('is-copied');
    const iconEl = row.querySelector('.dk-cmd-ic');
    if (iconEl) iconEl.innerHTML = ic('check');
    const old = this._timers.get(row);
    if (old) clearTimeout(old);
    this._timers.set(row, setTimeout(() => {
      this._timers.delete(row);
      if (!row.isConnected) return;
      row.classList.remove('is-copied');
      const el = row.querySelector('.dk-cmd-ic');
      if (el) el.innerHTML = ic('copy');
    }, COPY_REVERT_MS));
  }
}