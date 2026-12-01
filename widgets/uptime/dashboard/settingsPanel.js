/* ФАЙЛ: widgets/uptime/dashboard/settingsPanel.js — v1 (цвет, тест-режим, мастер, сброс, чипы) */
import { copyText } from '../../../js/utils/clipboard.js';
import { ic, BRAND_ACCENT, normalizeHex, isTrue, uptimeOf } from './constants.js';

export class SettingsPanel {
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
		console.log('[UptimeDash:settings] смонтирован');
	}
	unmount() {
		if (this.inputHandler) this.root.removeEventListener('input', this.inputHandler);
		if (this.changeHandler) this.root.removeEventListener('change', this.changeHandler);
		if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
		for (const t of this.chipTimers.values()) clearTimeout(t);
		this.chipTimers.clear();
	}
	_set(patch) {
		try {
			this.store.updateConfig({ widgets: { uptime: patch } });
			return true;
		} catch (e) {
			console.error('[UptimeDash:settings] Настройка не сохранилась:', e);
			this.toast.error('Настройка не сохранилась.');
			return false;
		}
	}
	_onInput(e) {
		const t = e.target;
		if (!t.hasAttribute || !t.hasAttribute('data-ut-key')) return;
		if (t.type !== 'color') return;
		const key = t.getAttribute('data-ut-key');
		if (key !== 'accentColor') return;
		const hex = document.getElementById('ut-color-hex');
		if (hex) hex.textContent = t.value;
		this._set({ accentColor: t.value });
	}
	_onChange(e) {
		const t = e.target;
		if (!t.hasAttribute || !t.hasAttribute('data-ut-key')) return;
		if (t.type !== 'checkbox') return;
		const key = t.getAttribute('data-ut-key');
		if (key !== 'isActive' && key !== 'testMode') return;
		this._set({ [key]: t.checked });
		if (key === 'isActive') {
			this.toast.show(t.checked ? 'Таймер показан на стриме.' : 'Таймер скрыт со стрима.', t.checked ? 'success' : 'info');
		} else {
			this.toast.show(t.checked ? 'Тест-режим включён: «В ЭФИРЕ» без стрима.' : 'Тест-режим выключен — статус снова с Twitch.', t.checked ? 'success' : 'info');
		}
	}
	_onClick(e) {
		const t = e.target;
		const chip = t.closest('.ut-chip');
		if (chip) { e.preventDefault(); this._copyChip(chip); return; }
		if (t.closest('#ut-color-brand')) {
			e.preventDefault();
			if (this._set({ accentColor: BRAND_ACCENT })) this.toast.info('Цвет возвращён к фирменному.');
			return;
		}
		if (t.closest('#ut-reset')) {
			e.preventDefault();
			this.store.resetWidgetToDefaults('uptime');
			this.toast.success('Настройки таймера сброшены.');
		}
	}
	async _copyChip(chip) {
		const text = chip.getAttribute('data-copy') || '';
		const ok = await copyText(text);
		if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
		this.toast.success(`Скопировано: ${text}`);
		const iconEl = chip.querySelector('.ut-chip-ic');
		if (iconEl) iconEl.innerHTML = ic('check');
		chip.classList.add('is-copied');
		const old = this.chipTimers.get(chip);
		if (old) clearTimeout(old);
		this.chipTimers.set(chip, setTimeout(() => {
			this.chipTimers.delete(chip);
			if (!chip.isConnected) return;
			chip.classList.remove('is-copied');
			const el = chip.querySelector('.ut-chip-ic');
			if (el) el.innerHTML = ic('copy');
		}, 1400));
	}
	render(state) {
		const c = uptimeOf(state);
		const active = c.isActive === undefined ? true : isTrue(c.isActive);
		const test = isTrue(c.testMode);
		const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
		const master = document.getElementById('ut-master');
		if (master && document.activeElement !== master && master.checked !== active) master.checked = active;
		const testEl = document.getElementById('ut-test');
		if (testEl && document.activeElement !== testEl && testEl.checked !== test) testEl.checked = test;
		const color = document.getElementById('ut-color');
		if (color && document.activeElement !== color && color.value !== accent) color.value = accent;
		const hex = document.getElementById('ut-color-hex');
		if (hex && hex.textContent !== accent) hex.textContent = accent;
	}
}