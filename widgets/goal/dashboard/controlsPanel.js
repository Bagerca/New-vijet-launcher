/* ФАЙЛ: widgets/goal/dashboard/controlsPanel.js — v1 (цель, подпись, цвет, лаборатория, чипы) */
import { copyText } from '../../../js/utils/clipboard.js';
import {
	ic, BRAND_COLOR, COMMANDS, TARGET_MIN, TARGET_MAX, TARGET_RANGE_MIN, TARGET_RANGE_MAX, TARGET_STEP,
	clampInt, normalizeHex, goalOf, goalActive, goalTarget, fmtInt, paintRange, setText
} from './constants.js';

export class ControlsPanel {
	constructor({ root, store, toast, getLive }) {
		this.root = root;
		this.store = store;
		this.toast = toast;
		this.getLive = getLive;
		this.scope = 'preview';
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
		console.log('[GoalDash:controls] смонтирован');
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
			this.store.updateConfig({ widgets: { goal: patch } });
			return true;
		} catch (e) {
			console.error('[GoalDash:controls] Настройка не сохранилась:', e);
			this.toast.error('Настройка не сохранилась.');
			return false;
		}
	}
	_writeTarget(value) {
		const next = clampInt(value, TARGET_MIN, TARGET_MAX, 200);
		this._set({ goalTarget: next });
		return next;
	}
	_baseFollowers() {
		const live = this.getLive ? this.getLive() : null;
		if (live) return Number(live.followers) || 0;
		return 0;
	}
	_sim(value) {
		this.store.broadcastAction('GOAL_SIMULATE', { followers: value, target: this.scope });
	}
	_onInput(e) {
		const t = e.target;
		if (t.id === 'gd-target') {
			const v = clampInt(t.value, TARGET_RANGE_MIN, TARGET_RANGE_MAX, 200);
			paintRange(t);
			const num = document.getElementById('gd-target-num');
			if (num && document.activeElement !== num) num.value = String(v);
			this._writeTarget(v);
			return;
		}
		if (t.id === 'gd-target-num') {
			if (t.value === '') return;
			const v = clampInt(t.value, TARGET_MIN, TARGET_MAX, 200);
			const range = document.getElementById('gd-target');
			if (range) { range.value = String(Math.max(TARGET_RANGE_MIN, Math.min(TARGET_RANGE_MAX, v))); paintRange(range); }
			this._writeTarget(v);
			return;
		}
		if (!t.hasAttribute || !t.hasAttribute('data-gd-key')) return;
		const key = t.getAttribute('data-gd-key');
		if (t.type === 'color') {
			setText('gd-color-hex', t.value);
			this._set({ [key]: t.value });
		} else if (t.type === 'text') {
			this._set({ [key]: t.value });
		}
	}
	_onChange(e) {
		const t = e.target;
		if (t.id === 'gd-target-num') {
			const v = clampInt(t.value, TARGET_MIN, TARGET_MAX, 200);
			t.value = String(v);
			this._writeTarget(v);
			return;
		}
		if (t.type === 'checkbox' && t.hasAttribute('data-gd-key')) {
			const key = t.getAttribute('data-gd-key');
			this._set({ [key]: t.checked });
			if (key === 'isActive') {
				this.toast.show(t.checked ? 'Шкала показана на стриме.' : 'Шкала скрыта со стрима.', t.checked ? 'success' : 'info');
			}
		}
	}
	_onClick(e) {
		const t = e.target;
		const chip = t.closest('.gd-chip');
		if (chip) { e.preventDefault(); this._copyChip(chip); return; }
		const scopeBtn = t.closest('[data-gd-scope]');
		if (scopeBtn) {
			e.preventDefault();
			this.scope = scopeBtn.getAttribute('data-gd-scope') === 'all' ? 'all' : 'preview';
			this.root.querySelectorAll('[data-gd-scope]').forEach(b => {
				const on = b.getAttribute('data-gd-scope') === this.scope;
				b.classList.toggle('is-active', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
			setText('gd-lab-note', this.scope === 'all'
				? 'Симуляция уходит и в превью, и в OBS — верните реальные значения до конца проверки.'
				: 'Сейчас симуляция уходит только в превью.');
			return;
		}
		if (t.closest('#gd-target-minus')) { e.preventDefault(); this._writeTarget(goalTarget(goalOf(this.store.getState())) - TARGET_STEP); return; }
		if (t.closest('#gd-target-plus')) { e.preventDefault(); this._writeTarget(goalTarget(goalOf(this.store.getState())) + TARGET_STEP); return; }
		if (t.closest('#gd-color-brand')) {
			e.preventDefault();
			if (this._set({ goalColor: BRAND_COLOR })) this.toast.info('Цвет возвращён к фирменному.');
			return;
		}
		if (t.closest('#gd-reset')) {
			e.preventDefault();
			this.store.resetWidgetToDefaults('goal');
			this.toast.success('Настройки шкалы сброшены.');
			return;
		}
		const lab = t.closest('[data-gd-lab]');
		if (lab) {
			e.preventDefault();
			const act = lab.getAttribute('data-gd-lab');
			const target = goalTarget(goalOf(this.store.getState()));
			if (act === 'clear') {
				this._sim(null);
				this.toast.info('Возвращаю реальные фолловеры.');
				return;
			}
			if (act === 'complete') {
				this._sim(target);
				this.toast.success('Подставлено значение цели — проверьте золотое состояние.');
				return;
			}
			if (act === 'set') {
				const input = document.getElementById('gd-sim-num');
				const v = clampInt(input ? input.value : target, 0, TARGET_MAX, target);
				if (input) input.value = String(v);
				this._sim(v);
				this.toast.success(`Симуляция: ${fmtInt(v)} фолловеров.`);
				return;
			}
			const delta = parseInt(act, 10) || 0;
			const next = clampInt(this._baseFollowers() + delta, 0, TARGET_MAX, delta);
			this._sim(next);
			this.toast.success(`Симуляция: +${delta} → ${fmtInt(next)}.`);
		}
	}
	async _copyChip(chip) {
		const text = chip.getAttribute('data-copy') || '';
		const ok = await copyText(text);
		if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
		this.toast.success(`Скопировано: ${text}`);
		const iconEl = chip.querySelector('.gd-chip-ic');
		if (iconEl) iconEl.innerHTML = ic('check');
		chip.classList.add('is-copied');
		const old = this.chipTimers.get(chip);
		if (old) clearTimeout(old);
		this.chipTimers.set(chip, setTimeout(() => {
			this.chipTimers.delete(chip);
			if (!chip.isConnected) return;
			chip.classList.remove('is-copied');
			const el = chip.querySelector('.gd-chip-ic');
			if (el) el.innerHTML = ic('copy');
		}, 1400));
	}
	render(state) {
		const c = goalOf(state);
		const active = goalActive(c);
		const target = goalTarget(c);
		const color = normalizeHex(c.goalColor, BRAND_COLOR);
		const master = document.getElementById('gd-master');
		if (master && document.activeElement !== master && master.checked !== active) master.checked = active;
		const range = document.getElementById('gd-target');
		if (range && document.activeElement !== range) {
			const v = String(Math.max(TARGET_RANGE_MIN, Math.min(TARGET_RANGE_MAX, target)));
			if (range.value !== v) range.value = v;
			paintRange(range);
		}
		const num = document.getElementById('gd-target-num');
		if (num && document.activeElement !== num && num.value !== String(target)) num.value = String(target);
		setText('gd-target-val', fmtInt(target));
		const minus = document.getElementById('gd-target-minus');
		const plus = document.getElementById('gd-target-plus');
		if (minus) minus.disabled = target <= TARGET_MIN;
		if (plus) plus.disabled = target >= TARGET_MAX;
		const title = document.getElementById('gd-title');
		if (title && document.activeElement !== title && title.value !== String(c.goalTitle ?? 'ФОЛЛОВЕРЫ:')) {
			title.value = String(c.goalTitle ?? 'ФОЛЛОВЕРЫ:');
		}
		const colorInput = document.getElementById('gd-color');
		if (colorInput && document.activeElement !== colorInput && colorInput.value !== color) colorInput.value = color;
		setText('gd-color-hex', color);
	}
}