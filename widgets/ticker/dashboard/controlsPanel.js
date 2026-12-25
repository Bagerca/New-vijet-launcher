// ФАЙЛ: widgets/ticker/dashboard/controlsPanel.js
/* ФАЙЛ: widgets/ticker/dashboard/controlsPanel.js — v3
*
* Левая панель: ротация (shuffle + живой прогресс цикла), оформление
* (бейдж, цвет) и лаборатория новостей (пресеты, срочная строка).
*
* ЧТО ИЗМЕНИЛОСЬ ПРОТИВ v2: ползунки и числовые поля скорости/интервала
* удалены вместе с их обработчиками. Темп задаётся паком; модераторам
* остаются команды !tickerspd и !tickerint.
*/
import {
  ic, esc, PRESETS, normalizeHex, tickerOf, setText
} from './constants.js';

export class ControlsPanel {
  constructor({ root, store, toast }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.inputHandler = null;
    this.changeHandler = null;
    this.clickHandler = null;
  }

  mount() {
    this.inputHandler = (e) => this._onInput(e);
    this.changeHandler = (e) => this._onChange(e);
    this.clickHandler = (e) => this._onClick(e);
    this.root.addEventListener('input', this.inputHandler);
    this.root.addEventListener('change', this.changeHandler);
    this.root.addEventListener('click', this.clickHandler);
    console.log('[TickerDash:controls] смонтирован (без ритма)');
  }

  unmount() {
    if (this.inputHandler) this.root.removeEventListener('input', this.inputHandler);
    if (this.changeHandler) this.root.removeEventListener('change', this.changeHandler);
    if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
  }

  _set(patch) {
    try { this.store.updateConfig({ widgets: { ticker: patch } }); return true; }
    catch (e) {
      console.error('[TickerDash:controls] Не сохранилось:', e);
      this.toast.error('Настройка не сохранилась.');
      return false;
    }
  }

  _onInput(e) {
    const t = e.target;
    if (!t.hasAttribute || !t.hasAttribute('data-tk-key')) return;
    const key = t.getAttribute('data-tk-key');
    if (t.type === 'color') {
      setText('tk-color-hex', t.value);
      this._set({ [key]: t.value });
    } else if (t.type === 'text') {
      this._set({ [key]: t.value });
    }
  }

  _onChange(e) {
    const t = e.target;
    if (t.type === 'checkbox' && t.hasAttribute('data-tk-key')) {
      const key = t.getAttribute('data-tk-key');
      this._set({ [key]: t.checked });
      if (key === 'shuffle') this.toast.info(t.checked ? 'Очередь перемешивается.' : 'Очередь идёт по порядку.');
    }
  }

  _onClick(e) {
    const t = e.target;
    const preset = t.closest('[data-tk-preset]');
    if (preset) {
      e.preventDefault();
      const p = PRESETS.find(x => x.id === preset.getAttribute('data-tk-preset'));
      if (!p) return;
      this.store.broadcastAction('TICKER_CUSTOM', { msg: p.msg, badge: p.badge, color: p.color });
      this.toast.success(`«${p.label}» отправлена в эфир.`);
      return;
    }
    if (t.closest('#tk-color-brand')) {
      e.preventDefault();
      if (this._set({ accentColor: '#00ff66' })) this.toast.info('Цвет возвращён к фирменному.');
      return;
    }
    if (t.closest('#tk-lab-send')) {
      e.preventDefault();
      const msg = document.getElementById('tk-lab-msg');
      const badge = document.getElementById('tk-lab-badge');
      const color = document.getElementById('tk-lab-color');
      const text = msg ? msg.value.trim() : '';
      if (!text) { this.toast.info('Введите текст новости.'); return; }
      this.store.broadcastAction('TICKER_CUSTOM', {
        msg: esc(text),
        badge: badge ? badge.value : 'АЛЕРТ',
        color: color ? color.value : '#00ff66'
      });
      this.toast.success('Срочная новость отправлена.');
      return;
    }
    if (t.closest('#tk-skip')) { e.preventDefault(); this.store.broadcastAction('TICKER_SKIP', {}); this.toast.info('Текущая новость пропущена.'); return; }
    if (t.closest('#tk-next')) { e.preventDefault(); this.store.broadcastAction('TICKER_NEXT', {}); this.toast.info('Показываю следующую новость.'); return; }
  }

  /** Прогресс цикла: такт дашборда 1 с, ширину плавно доводит CSS. */
  _tickCycle(live) {
    const fill = document.getElementById('tk-cycle-fill');
    const left = document.getElementById('tk-cycle-left');
    if (!fill || !left) return;
    const now = Date.now();
    if (live && live.state === 'showing' && live.showUntil > live.showStart) {
      const ratio = Math.max(0, Math.min(1, (now - live.showStart) / (live.showUntil - live.showStart)));
      fill.style.width = `${(ratio * 100).toFixed(2)}%`;
      if (left.textContent !== 'в эфире') left.textContent = 'в эфире';
      return;
    }
    if (live && live.nextAt && live.interval) {
      const span = live.interval * 1000;
      const ratio = Math.max(0, Math.min(1, 1 - (live.nextAt - now) / span));
      fill.style.width = `${(ratio * 100).toFixed(2)}%`;
      const rest = Math.max(0, Math.ceil((live.nextAt - now) / 1000));
      const text = `через ${rest} с`;
      if (left.textContent !== text) left.textContent = text;
      return;
    }
    fill.style.width = '0%';
    const text = !live ? 'нет сигнала' : 'ожидание';
    if (left.textContent !== text) left.textContent = text;
  }

  render(state, live) {
    const c = tickerOf(state);
    const shuffle = document.getElementById('tk-shuffle');
    const sh = c.shuffle === undefined ? true : (c.shuffle === true || String(c.shuffle) === 'true');
    if (shuffle && document.activeElement !== shuffle && shuffle.checked !== sh) shuffle.checked = sh;
    const badge = document.getElementById('tk-badge-text');
    if (badge && document.activeElement !== badge && badge.value !== String(c.badgeText ?? 'ИНФО')) badge.value = String(c.badgeText ?? 'ИНФО');
    const accent = normalizeHex(c.accentColor, '#00ff66');
    const color = document.getElementById('tk-color');
    if (color && document.activeElement !== color && color.value !== accent) color.value = accent;
    setText('tk-color-hex', accent);
    this._tickCycle(live);
  }
}