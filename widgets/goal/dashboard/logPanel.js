/* ФАЙЛ: widgets/goal/dashboard/logPanel.js — v1 (журнал прироста фолловеров + метрики) */
import { ic, esc, setText, fmtInt, LOG_KEY, LOG_MAX, ARM_MS, goalTarget, goalOf } from './constants.js';

function fmtTime(ts) {
	try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
	catch (e) { return '--:--:--'; }
}

export class LogPanel {
	constructor({ root, toast }) {
		this.root = root;
		this.toast = toast;
		this.entries = [];
		this.clickHandler = null;
		this.armed = false;
		this.armTimer = null;
		this._sig = '';
	}
	mount() {
		this.clickHandler = (e) => this._onClick(e);
		const panel = this.root.querySelector('.gd-log-panel');
		if (panel) panel.addEventListener('click', this.clickHandler);
		this.load();
		this.render(null, null);
		console.log('[GoalDash:log] смонтирован');
	}
	unmount() {
		const panel = this.root.querySelector('.gd-log-panel');
		if (panel && this.clickHandler) panel.removeEventListener('click', this.clickHandler);
		if (this.armTimer) clearTimeout(this.armTimer);
		this.armed = false;
	}
	load() {
		try {
			const raw = localStorage.getItem(LOG_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw);
			if (!Array.isArray(parsed)) return;
			this.entries = parsed
				.filter(e => e && typeof e.ts === 'number' && typeof e.delta === 'number')
				.slice(0, LOG_MAX);
			console.log(`[GoalDash:log] записей: ${this.entries.length}`);
		} catch (e) {
			console.warn('[GoalDash:log] журнал не читается:', e);
			this.entries = [];
		}
	}
	save() {
		try { localStorage.setItem(LOG_KEY, JSON.stringify(this.entries.slice(0, LOG_MAX))); }
		catch (e) { console.warn('[GoalDash:log] не сохранился:', e); }
	}
	push(entry) {
		if (!entry || !entry.delta) return;
		this.entries.unshift(entry);
		if (this.entries.length > LOG_MAX) this.entries.length = LOG_MAX;
		this.save();
	}
	_disarm() {
		this.armed = false;
		if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
		const btn = document.getElementById('gd-log-clear');
		if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = `${ic('trash')} Очистить`; }
	}
	_onClick(e) {
		const btn = e.target.closest('#gd-log-clear');
		if (!btn) return;
		e.preventDefault();
		if (this.entries.length === 0) { this.toast.info('Журнал уже пуст.'); return; }
		if (!this.armed) {
			this.armed = true;
			btn.classList.add('is-armed');
			btn.innerHTML = `${ic('check')} Точно очистить?`;
			this.toast.info('Очистка журнала — подтвердите повторным нажатием.');
			if (this.armTimer) clearTimeout(this.armTimer);
			this.armTimer = setTimeout(() => this._disarm(), ARM_MS);
			return;
		}
		this._disarm();
		this.entries = [];
		this._sig = '';
		this.save();
		this.render(null, null);
		this.toast.success('Журнал очищен.');
	}
	render(state, live) {
		const gain = this.entries.reduce((s, e) => s + Math.max(0, e.delta), 0);
		const max = this.entries.reduce((m, e) => Math.max(m, e.delta), 0);
		setText('gd-stat-gain', fmtInt(gain));
		setText('gd-stat-max', `+${fmtInt(max)}`);
		if (state) {
			const target = goalTarget(goalOf(state));
			const followers = live ? Number(live.followers) || 0 : 0;
			const left = Math.max(0, target - followers);
			setText('gd-stat-left', live ? fmtInt(left) : '—');
		}
		setText('gd-log-count', this.entries.length);
		const empty = document.getElementById('gd-log-empty');
		if (empty) empty.classList.toggle('is-hidden', this.entries.length > 0);
		const sig = `${this.entries.length}:${this.entries[0]?.ts || 0}`;
		if (sig === this._sig) return;
		this._sig = sig;
		const list = document.getElementById('gd-log');
		if (!list) return;
		list.innerHTML = this.entries.map(e => `
<div class="gd-log-row">
<span class="gd-log-time">${fmtTime(e.ts)}</span>
<span class="gd-log-delta">+${fmtInt(e.delta)}</span>
<span class="gd-log-count">→ ${fmtInt(e.followers)}</span>
</div>`).join('');
		const scroll = document.getElementById('gd-log-scroll');
		if (scroll) scroll.scrollTop = 0;
	}
}