/* ФАЙЛ: widgets/goal/dashboard/stage.js — v1 (живое превью шкалы 440×100) */
import { WIDGET_W, WIDGET_H, BRAND_COLOR, normalizeHex, goalOf, goalActive } from './constants.js';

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
		const stage = document.getElementById('gd-stage');
		this.resizeObs = new ResizeObserver(() => this.scale());
		if (stage) this.resizeObs.observe(stage);
		this.createIframe();
		console.log('[GoalDash:stage] смонтирован');
	}
	unmount() {
		if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
		if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
		this.destroyIframe();
	}
	_onClick(e) {
		const t = e.target;
		if (t.closest('#gd-refresh')) {
			e.preventDefault();
			const btn = document.getElementById('gd-refresh');
			if (btn) { btn.classList.add('is-spin'); setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900); }
			this.refresh();
			this.toast.info('Превью перезапущено.');
			return;
		}
		if (t.closest('#gd-off-show')) {
			e.preventDefault();
			try {
				this.store.updateConfig({ widgets: { goal: { isActive: true } } });
				this.toast.success('Шкала снова на экране.');
			} catch (err) {
				console.error('[GoalDash:stage] Не удалось показать шкалу:', err);
				this.toast.error('Настройка не сохранилась.');
			}
		}
	}
	refresh() {
		this.destroyIframe();
		this.createIframe();
	}
	createIframe() {
		if (this.iframe) return;
		const frame = document.getElementById('gd-stage-frame');
		if (!frame) return;
		this.loaded = false;
		const loading = document.getElementById('gd-stage-loading');
		if (loading) loading.classList.remove('is-hidden');
		const f = document.createElement('iframe');
		f.id = 'gd-preview-iframe';
		f.className = 'gd-iframe';
		f.title = 'Превью шкалы цели';
		f.setAttribute('scrolling', 'no');
		// Относительный путь: работает и в Electron (file://), и по http.
		f.src = `widgets/goal/index.html?preview=1&cb=${Date.now()}`;
		f.onload = () => {
			if (this.iframe !== f) return;
			this.loaded = true;
			const l = document.getElementById('gd-stage-loading');
			if (l) l.classList.add('is-hidden');
			this.scale();
			this.store.broadcastAction('GOAL_REQUEST_STATE', {});
		};
		f.onerror = () => {
			if (this.iframe !== f) return;
			const l = document.getElementById('gd-stage-loading');
			if (l) l.classList.add('is-hidden');
			this.toast.error('Не удалось загрузить превью виджета.');
		};
		frame.appendChild(f);
		this.iframe = f;
		clearTimeout(this.loadTimer);
		this.loadTimer = setTimeout(() => {
			if (!this.loaded) {
				const l = document.getElementById('gd-stage-loading');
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
		document.querySelectorAll('iframe#gd-preview-iframe').forEach(f => f.remove());
		this.loaded = false;
	}
	scale() {
		const stage = document.getElementById('gd-stage');
		if (!stage || !this.iframe) return;
		const w = stage.clientWidth;
		const h = stage.clientHeight;
		if (w <= 0 || h <= 0) return;
		const s = Math.min(w / WIDGET_W, h / WIDGET_H) * 0.9;
		this.iframe.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
	}
	evaluate(state, live) {
		const c = goalOf(state);
		const active = goalActive(c);
		const color = normalizeHex(c.goalColor, BRAND_COLOR);
		const stage = document.getElementById('gd-stage');
		if (stage) {
			stage.classList.toggle('is-off', !active);
			stage.style.setProperty('--stage-accent', color);
		}
		const off = document.getElementById('gd-stage-off');
		if (off) off.classList.toggle('is-hidden', active);
		const loading = document.getElementById('gd-stage-loading');
		if (loading && this.loaded) loading.classList.add('is-hidden');
		const sim = document.getElementById('gd-hud-sim');
		if (sim) sim.classList.toggle('is-hidden', !(live && live.simulated));
		this.scale();
	}
}