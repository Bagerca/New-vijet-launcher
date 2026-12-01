/* ФАЙЛ: widgets/ticker/dashboard/controlsPanel.js — v1 (ритм, оформление, лаборатория, чипы команд) */
import { copyText } from '../../../js/utils/clipboard.js';
import {
	ic, esc, PRESETS, SPEED_MIN, SPEED_MAX, INT_MIN, INT_MAX, INT_RANGE_MAX,
	clampInt, normalizeHex, tickerOf, tickerActive, paintRange, setText
} from './constants.js';

export class ControlsPanel {
	constructor({ root, store, toast }) {
		this.root = root;
		this.store = store;
		this.toast = toast;
		this.inputHandler = null;
		this.changeHandler = null;
		this.clickHandler = null;
		this.chipTimers = new Map();
	}
	mount() {
		this.inputHandler = (e) => this._onInput(e);
		this.changeHandler = (e) => this._onChange(e);
		this.clickHandler = (e) => this._onClick(e);
		this.root.addEventListener('input', this.inputHandler);
		this.root.addEventListener('change', this.changeHandler);
		this.root.addEventListener('click', this.clickHandler);
		console.log('[TickerDash:controls] смонтирован');
	}
	unmount() {
		if (this.inputHandler) this.root.removeEventListener('input', this.inputHandler);
		if (this.changeHandler) this.root.removeEventListener('change', this.changeHandler);
		if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
		for (const t of this.chipTimers.values()) clearTimeout(t);
		this.chipTimers.clear();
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
		if (t.id === 'tk-speed') {
			const v = clampInt(t.value, SPEED_MIN, SPEED_MAX, 120);
			paintRange(t);
			const num = document.getElementById('tk-speed-num');
			if (num && document.activeElement !== num) num.value = String(v);
			this._set({ speed: v });
			return;
		}
		if (t.id === 'tk-speed-num') {
			if (t.value === '') return;
			const v = clampInt(t.value, SPEED_MIN, SPEED_MAX, 120);
			const range = document.getElementById('tk-speed');
			if (range) { range.value = String(v); paintRange(range); }
			this._set({ speed: v });
			return;
		}
		if (t.id === 'tk-interval') {
			const v = clampInt(t.value, INT_MIN, INT_MAX, 60);
			paintRange(t);
			const num = document.getElementById('tk-interval-num');
			if (num && document.activeElement !== num) num.value = String(v);
			this._set({ interval: v });
			return;
		}
		if (t.id === 'tk-interval-num') {
			if (t.value === '') return;
			const v = clampInt(t.value, INT_MIN, INT_MAX, 60);
			const range = document.getElementById('tk-interval');
			if (range) { range.value = String(Math.min(INT_RANGE_MAX, v)); paintRange(range); }
			this._set({ interval: v });
			return;
		}
		if (!t.hasAttribute || !t.hasAttribute('data-tk-key')) return;
		const key = t.getAttribute('data-tk-key');
		if (key === 'messages') return;
		if (t.type === 'color') {
			setText('tk-color-hex', t.value);
			this._set({ [key]: t.value });
		} else if (t.type === 'text') {
			this._set({ [key]: t.value });
		}
	}
	_onChange(e) {
		const t = e.target;
		if (t.id === 'tk-speed-num') { t.value = String(clampInt(t.value, SPEED_MIN, SPEED_MAX, 120)); this._set({ speed: Number(t.value) }); return; }
		if (t.id === 'tk-interval-num') { t.value = String(clampInt(t.value, INT_MIN, INT_MAX, 60)); this._set({ interval: Number(t.value) }); return; }
		if (t.type === 'checkbox' && t.hasAttribute('data-tk-key')) {
			const key = t.getAttribute('data-tk-key');
			this._set({ [key]: t.checked });
			if (key === 'isActive') this.toast.show(t.checked ? 'Строка показана на стриме.' : 'Строка скрыта со стрима.', t.checked ? 'success' : 'info');
			if (key === 'shuffle') this.toast.info(t.checked ? 'Очередь перемешивается.' : 'Очередь идёт по порядку.');
		}
	}
	_onClick(e) {
		const t = e.target;
		const chip = t.closest('.tk-chip');
		if (chip) { e.preventDefault(); this._copyChip(chip); return; }
		const preset = t.closest('[data-tk-preset]');
		if (preset) {
			e.preventDefault();
			const p = PRESETS.find(x => x.id === preset.getAttribute('data-tk-preset'));
			if (!p) return;
			this.store.broadcastAction('TICKER_CUSTOM', { msg: p.msg, badge: p.badge, color: p.color });
			this.toast.success(`«${p.label}» отправлена в эфир.`);
			return;
		}
		if (t.closest('#tk-color-brand')) { e.preventDefault(); if (this._set({ accentColor: '#00ff66' })) this.toast.info('Цвет возвращён к фирменному.'); return; }
		if (t.closest('#tk-reset')) { e.preventDefault(); this.store.resetWidgetToDefaults('ticker'); this.toast.success('Настройки строки сброшены.'); return; }
		if (t.closest('#tk-lab-send')) {
			e.preventDefault();
			const msg = document.getElementById('tk-lab-msg');
			const badge = document.getElementById('tk-lab-badge');
			const color = document.getElementById('tk-lab-color');
			const text = msg ? msg.value.trim() : '';
			if (!text) { this.toast.info('Введите текст новости.'); return; }
			this.store.broadcastAction('TICKER_CUSTOM', { msg: esc(text), badge: badge ? badge.value : 'АЛЕРТ', color: color ? color.value : '#00ff66' });
			this.toast.success('Срочная новость отправлена.');
			return;
		}
		if (t.closest('#tk-skip')) { e.preventDefault(); this.store.broadcastAction('TICKER_SKIP', {}); this.toast.info('Текущая новость пропущена.'); return; }
		if (t.closest('#tk-next')) { e.preventDefault(); this.store.broadcastAction('TICKER_NEXT', {}); this.toast.info('Показываю следующую новость.'); return; }
	}
	async _copyChip(chip) {
		const text = chip.getAttribute('data-copy') || '';
		const ok = await copyText(text);
		if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
		this.toast.success(`Скопировано: ${text}`);
		const iconEl = chip.querySelector('.tk-chip-ic');
		if (iconEl) iconEl.innerHTML = ic('check');
		chip.classList.add('is-copied');
		const old = this.chipTimers.get(chip);
		if (old) clearTimeout(old);
		this.chipTimers.set(chip, setTimeout(() => {
			this.chipTimers.delete(chip);
			if (!chip.isConnected) return;
			chip.classList.remove('is-copied');
			const el = chip.querySelector('.tk-chip-ic');
			if (el) el.innerHTML = ic('copy');
		}, 1400));
	}
	render(state) {
		const c = tickerOf(state);
		const active = tickerActive(c);
		const speed = clampInt(c.speed, SPEED_MIN, SPEED_MAX, 120);
		const interval = clampInt(c.interval, INT_MIN, INT_MAX, 60);
		const master = document.getElementById('tk-master');
		if (master && document.activeElement !== master && master.checked !== active) master.checked = active;
		const shuffle = document.getElementById('tk-shuffle');
		const sh = c.shuffle === undefined ? true : (c.shuffle === true || String(c.shuffle) === 'true');
		if (shuffle && document.activeElement !== shuffle && shuffle.checked !== sh) shuffle.checked = sh;
		const pairs = [
			['tk-speed', 'tk-speed-num', speed, SPEED_MIN, SPEED_MAX],
			['tk-interval', 'tk-interval-num', interval, INT_MIN, INT_RANGE_MAX]
		];
		pairs.forEach(([rangeId, numId, value, min, max]) => {
			const range = document.getElementById(rangeId);
			if (range && document.activeElement !== range) {
				const v = String(clampInt(value, min, max, min));
				if (range.value !== v) range.value = v;
				paintRange(range);
			}
			const num = document.getElementById(numId);
			if (num && document.activeElement !== num && num.value !== String(value)) num.value = String(value);
		});
		const badge = document.getElementById('tk-badge-text');
		if (badge && document.activeElement !== badge && badge.value !== String(c.badgeText ?? 'ИНФО')) badge.value = String(c.badgeText ?? 'ИНФО');
		const accent = normalizeHex(c.accentColor, '#00ff66');
		const color = document.getElementById('tk-color');
		if (color && document.activeElement !== color && color.value !== accent) color.value = accent;
		setText('tk-color-hex', accent);
	}
}