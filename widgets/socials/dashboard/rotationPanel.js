// widgets/socials/dashboard/rotationPanel.js
/* ФАЙЛ: widgets/socials/dashboard/rotationPanel.js — v4
* Ротация: интервал смены, живой прогресс цикла и кнопка «Следующая соцсеть».
* Переключатель адресата удалён — действия всегда уходят и в превью, и в OBS.
*/
import { activeNetworks, intervalFrom } from '../networks.js';
import { INT_MIN, INT_MAX, INT_RANGE_MAX, paintRange } from './constants.js';

export class RotationPanel {
  constructor({ root, store, toast, onNext }) {
    this.root = root;
    this.store = store;
    this.toast = toast;
    this.onNext = onNext;
    this.clickHandler = null;
    this.inputHandler = null;
    this.changeHandler = null;
  }

  mount() {
    this.clickHandler = (e) => this._onClick(e);
    this.inputHandler = (e) => this._onInput(e);
    this.changeHandler = (e) => this._onChange(e);
    this.root.addEventListener('click', this.clickHandler);
    this.root.addEventListener('input', this.inputHandler);
    this.root.addEventListener('change', this.changeHandler);
    console.log('[SocialsDash:rotation] смонтирован');
  }

  unmount() {
    if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
    if (this.inputHandler) this.root.removeEventListener('input', this.inputHandler);
    if (this.changeHandler) this.root.removeEventListener('change', this.changeHandler);
  }

  _setInterval(value) {
    const n = parseInt(value, 10);
    if (isNaN(n)) return;
    const clamped = Math.max(INT_MIN, Math.min(INT_MAX, n));
    try {
      this.store.updateConfig({ widgets: { socials: { interval: clamped } } });
    } catch (e) {
      console.error('[SocialsDash:rotation] Интервал не сохранился:', e);
      this.toast.error('Интервал не сохранился.');
    }
  }

  _onInput(e) {
    const t = e.target;
    if (t.id === 'sd-interval') {
      paintRange(t);
      const num = document.getElementById('sd-interval-num');
      if (num && document.activeElement !== num) num.value = t.value;
      this._setInterval(t.value);
      return;
    }
    if (t.id === 'sd-interval-num') {
      if (t.value === '') return;
      const n = parseInt(t.value, 10);
      if (isNaN(n)) return;
      const clamped = Math.max(INT_MIN, Math.min(INT_MAX, n));
      const range = document.getElementById('sd-interval');
      if (range) {
        range.value = String(Math.max(INT_MIN, Math.min(INT_RANGE_MAX, clamped)));
        paintRange(range);
      }
      this._setInterval(clamped);
    }
  }

  _onChange(e) {
    const t = e.target;
    if (t.id !== 'sd-interval-num') return;
    const n = Math.max(INT_MIN, Math.min(INT_MAX, parseInt(t.value, 10) || 30));
    t.value = String(n);
    this._setInterval(n);
  }

  _onClick(e) {
    if (!e.target.closest('#sd-next')) return;
    e.preventDefault();
    if (this.onNext) this.onNext();
  }

  /** Прогресс цикла: такт дашборда 1 с, ширину плавно доводит CSS. */
  _tickCycle(live) {
    const fill = document.getElementById('sd-cycle-fill');
    const left = document.getElementById('sd-cycle-left');
    if (!fill || !left) return;
    if (!live || !live.visible || live.total < 2 || !live.interval) {
      fill.style.width = '0%';
      const text = !live ? 'нет сигнала'
        : (!live.visible ? 'ротатор скрыт' : (live.total < 2 ? 'ротация не нужна' : 'нет данных'));
      if (left.textContent !== text) left.textContent = text;
      return;
    }
    const elapsed = (Date.now() - live.ts) / 1000;
    const ratio = Math.max(0, Math.min(1, elapsed / live.interval));
    fill.style.width = `${(ratio * 100).toFixed(2)}%`;
    const rest = Math.max(0, Math.ceil(live.interval - elapsed));
    const text = `смена через ${rest} с`;
    if (left.textContent !== text) left.textContent = text;
  }

  render(state, live) {
    const c = state.config.widgets.socials || {};
    const interval = intervalFrom(c);
    const list = activeNetworks(c);

    const range = document.getElementById('sd-interval');
    if (range && document.activeElement !== range) {
      const v = String(Math.max(INT_MIN, Math.min(INT_RANGE_MAX, interval)));
      if (range.value !== v) range.value = v;
      paintRange(range);
    }
    const num = document.getElementById('sd-interval-num');
    if (num && document.activeElement !== num && num.value !== String(interval)) num.value = String(interval);

    const next = document.getElementById('sd-next');
    if (next) {
      next.disabled = list.length < 2;
      next.title = list.length < 2 ? 'Нужно минимум две активные соцсети' : 'Показать следующую соцсеть';
    }

    this._tickCycle(live);
  }
}