/* ФАЙЛ: widgets/ticker/dashboard/stage.js — v1 (живое превью строки 860×120) */
import { WIDGET_W, WIDGET_H, normalizeHex, tickerOf, tickerActive, setText } from './constants.js';

export class StageController {
	constructor({ root, store, toast }) {
		this.root = root;
		this.store = store;
		this.toast = toast;
		this.iframe = null;
		this.loaded = false;
		this.resizeObs = null;
		this.clickHandler = null;
		this.loadTimer = null;
	}
	mount() {
		this.clickHandler = (e) => this._onClick(e);
		this.root.addEventListener('click', this.clickHandler);
		const stage = document.getElementById('tk-stage');
		this.resizeObs = new ResizeObserver(() => this.scale());
		if (stage) this.resizeObs.observe(stage);
		this.createIframe();
		console.log('[TickerDash:stage] смонтирован');
	}
	unmount() {
		if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
		if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
		this.destroyIframe();
	}
	_onClick(e) {
		const t = e.target;
		if (t.closest('#tk-refresh')) {
			e.preventDefault();
			const btn = document.getElementById('tk-refresh');
			if (btn) { btn.classList.add('is-spin'); setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900); }
			this.refresh();
			this.toast.info('Превью перезапущено.');
			return;
		}
		if (t.closest('#tk-off-show')) {
			e.preventDefault();
			try {
				this.store.updateConfig({ widgets: { ticker: { isActive: true } } });
				this.toast.success('Строка снова на экране.');
			} catch (err) {
				console.error('[TickerDash:stage] Не удалось показать строку:', err);
				this.toast.error('Настройка не сохранилась.');
			}
		}
	}
	refresh() { this.destroyIframe(); this.createIframe(); }
	createIframe() {
		if (this.iframe) return;
		const frame = document.getElementById('tk-stage-frame');
		if (!frame) return;
		this.loaded = false;
		const loading = document.getElementById('tk-stage-loading');
		if (loading) loading.classList.remove('is-hidden');
		const f = document.createElement('iframe');
		f.id = 'tk-preview-iframe';
		f.className = 'tk-iframe';
		f.title = 'Превью бегущей строки';
		f.setAttribute('scrolling', 'no');
		f.src = `widgets/ticker/index.html?preview=1&cb=${Date.now()}`;
		f.onload = () => {
			if (this.iframe !== f) return;
			this.loaded = true;
			const l = document.getElementById('tk-stage-loading');
			if (l) l.classList.add('is-hidden');
			this.scale();
			this.store.broadcastAction('TICKER_REQUEST_STATE', {});
		};
		f.onerror = () => {
			if (this.iframe !== f) return;
			const l = document.getElementById('tk-stage-loading');
			if (l) l.classList.add('is-hidden');
			this.toast.error('Не удалось загрузить превью виджета.');
		};
		frame.appendChild(f);
		this.iframe = f;
		clearTimeout(this.loadTimer);
		this.loadTimer = setTimeout(() => {
			if (!this.loaded) {
				const l = document.getElementById('tk-stage-loading');
				if (l) l.classList.add('is-hidden');
			}
		}, 6000);
		this.scale();
	}
	destroyIframe() {
		clearTimeout(this.loadTimer);
		this.loadTimer = null;
		if (this.iframe) {
			const f = this.iframe;
			this.iframe = null;
			try { f.src = 'about:blank'; } catch (e) {}
			f.remove();
		}
		document.querySelectorAll('iframe#tk-preview-iframe').forEach(f => f.remove());
		this.loaded = false;
	}
	scale() {
		const stage = document.getElementById('tk-stage');
		if (!stage || !this.iframe) return;
		const w = stage.clientWidth;
		const h = stage.clientHeight;
		if (w <= 0 || h <= 0) return;
		const s = Math.min(w / WIDGET_W, h / WIDGET_H) * 0.94;
		this.iframe.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
	}
	evaluate(state, live) {
		const c = tickerOf(state);
		const active = tickerActive(c);
		const accent = normalizeHex(c.accentColor, '#00ff66');
		const stage = document.getElementById('tk-stage');
		if (stage) {
			stage.classList.toggle('is-off', !active);
			stage.style.setProperty('--stage-accent', accent);
		}
		const off = document.getElementById('tk-stage-off');
		if (off) off.classList.toggle('is-hidden', active);
		const loading = document.getElementById('tk-stage-loading');
		if (loading && this.loaded) loading.classList.add('is-hidden');
		const hud = document.getElementById('tk-hud-state');
		if (hud) {
			const label = !active ? 'СКРЫТА' : (live ? (live.state === 'showing' ? 'В ЭФИРЕ' : (live.state === 'leaving' ? 'УХОДИТ' : 'ОЖИДАНИЕ')) : 'ОЖИДАНИЕ');
			setText('tk-hud-state', label);
			hud.classList.toggle('is-live', Boolean(live) && live.state === 'showing' && active);
		}
		this.scale();
	}
}