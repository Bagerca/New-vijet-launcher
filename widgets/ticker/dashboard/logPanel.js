/* ФАЙЛ: widgets/ticker/dashboard/logPanel.js — v1 (журнал показов + метрики) */
import { ic, esc, setText, LOG_KEY, LOG_MAX, ARM_MS } from './constants.js';

function fmtTime(ts) {
	try { return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
	catch (e) { return '--:--:--'; }
}

export class LogPanel {
	constructor({ root, toast }) {
		this.root = root;
		this.toast = toast;
		this.entries = [];
		this.stats = { total: 0, priority: 0, durSum: 0, durCount: 0 };
		this.clickHandler = null;
		this.armed = false;
		this.armTimer = null;
		this._sig = '';
	}
	mount() {
		this.clickHandler = (e) => this._onClick(e);
		const panel = this.root.querySelector('.tk-log-panel');
		if (panel) panel.addEventListener('click', this.clickHandler);
		this.load();
		this.render();
		console.log('[TickerDash:log] смонтирован');
	}
	unmount() {
		const panel = this.root.querySelector('.tk-log-panel');
		if (panel && this.clickHandler) panel.removeEventListener('click', this.clickHandler);
		if (this.armTimer) clearTimeout(this.armTimer);
		this.armed = false;
	}
	load() {
		try {
			const raw = localStorage.getItem(LOG_KEY);
			if (!raw) return;
			const p = JSON.parse(raw);
			if (!p || !Array.isArray(p.entries)) return;
			this.entries = p.entries.slice(0, LOG_MAX);
			this.stats = {
				total: Number(p.total) || 0,
				priority: Number(p.priority) || 0,
				durSum: Number(p.durSum) || 0,
				durCount: Number(p.durCount) || 0
			};
			console.log(`[TickerDash:log] записей: ${this.entries.length}`);
		} catch (e) {
			console.warn('[TickerDash:log] журнал не читается:', e);
			this.entries = [];
		}
	}
	save() {
		try {
			localStorage.setItem(LOG_KEY, JSON.stringify({
				entries: this.entries.slice(0, LOG_MAX),
				total: this.stats.total,
				priority: this.stats.priority,
				durSum: this.stats.durSum,
				durCount: this.stats.durCount
			}));
		} catch (e) { console.warn('[TickerDash:log] не сохранился:', e); }
	}
	push(p) {
		if (!p) return;
		this.stats.total++;
		if (p.priority) this.stats.priority++;
		const dur = Number(p.duration) || 0;
		if (dur > 0) { this.stats.durSum += dur; this.stats.durCount++; }
		this.entries.unshift({
			ts: Number(p.ts) || Date.now(),
			source: p.source === 'obs' ? 'obs' : 'preview',
			text: String(p.text || ''),
			badge: String(p.badge || 'ИНФО'),
			color: /^#[0-9a-f]{6}$/i.test(String(p.color || '')) ? p.color : '#00ff66',
			priority: !!p.priority
		});
		if (this.entries.length > LOG_MAX) this.entries.length = LOG_MAX;
		this.save();
		this.render();
	}
	_disarm() {
		this.armed = false;
		if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
		const btn = document.getElementById('tk-log-clear');
		if (btn) { btn.classList.remove('is-armed'); btn.innerHTML = `${ic('trash')} Очистить`; }
	}
	_onClick(e) {
		const btn = e.target.closest('#tk-log-clear');
		if (!btn) return;
		e.preventDefault();
		if (this.entries.length === 0 && this.stats.total === 0) { this.toast.info('Журнал уже пуст.'); return; }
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
		this.stats = { total: 0, priority: 0, durSum: 0, durCount: 0 };
		this._sig = '';
		this.save();
		this.render();
		this.toast.success('Журнал очищен.');
	}
	render() {
		setText('tk-stat-total', this.stats.total);
		setText('tk-stat-priority', this.stats.priority);
		setText('tk-stat-avg', this.stats.durCount ? `${Math.round(this.stats.durSum / this.stats.durCount)}с` : '—');
		setText('tk-log-count', this.entries.length);
		const empty = document.getElementById('tk-log-empty');
		if (empty) empty.classList.toggle('is-hidden', this.entries.length > 0);
		const sig = `${this.entries.length}:${this.entries[0]?.ts || 0}`;
		if (sig === this._sig) return;
		this._sig = sig;
		const list = document.getElementById('tk-log');
		if (!list) return;
		list.innerHTML = this.entries.map(e => `
<div class="tk-log-row ${e.priority ? 'is-priority' : ''}" style="--row-color:${esc(e.color)}">
<span class="tk-log-time">${fmtTime(e.ts)}</span>
<span class="tk-log-badge">${esc(e.badge)}</span>
<span class="tk-log-text">${esc(e.text)}</span>
<span class="tk-log-src">${e.source === 'obs' ? 'OBS' : 'PREVIEW'}</span>
</div>`).join('');
		const scroll = document.getElementById('tk-log-scroll');
		if (scroll) scroll.scrollTop = 0;
	}
}