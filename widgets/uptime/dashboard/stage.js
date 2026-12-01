/* ФАЙЛ: widgets/uptime/dashboard/stage.js — v1 (живое превью капсулы 300×100) */
import { WIDGET_W, WIDGET_H, BRAND_ACCENT, normalizeHex, isTrue, uptimeOf } from './constants.js';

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
		const stage = document.getElementById('ut-stage');
		this.resizeObs = new ResizeObserver(() => this.scale());
		if (stage) this.resizeObs.observe(stage);
		this.createIframe();
		console.log('[UptimeDash:stage] смонтирован');
	}
	unmount() {
		if (this.clickHandler) this.root.removeEventListener('click', this.clickHandler);
		if (this.resizeObs) { this.resizeObs.disconnect(); this.resizeObs = null; }
		this.destroyIframe();
	}
	_onClick(e) {
		const t = e.target;
		if (t.closest('#ut-refresh')) {
			e.preventDefault();
			const btn = document.getElementById('ut-refresh');
			if (btn) { btn.classList.add('is-spin'); setTimeout(() => { if (btn.isConnected) btn.classList.remove('is-spin'); }, 900); }
			this.refresh();
			this.toast.info('Превью перезапущено.');
			return;
		}
		if (t.closest('#ut-off-show')) {
			e.preventDefault();
			try {
				this.store.updateConfig({ widgets: { uptime: { isActive: true } } });
				this.toast.success('Таймер снова на экране.');
			} catch (err) {
				console.error('[UptimeDash:stage] Не удалось показать таймер:', err);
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
		const frame = document.getElementById('ut-stage-frame');
		if (!frame) return;
		this.loaded = false;
		const loading = document.getElementById('ut-stage-loading');
		if (loading) loading.classList.remove('is-hidden');
		const f = document.createElement('iframe');
		f.id = 'ut-preview-iframe';
		f.className = 'ut-iframe';
		f.title = 'Превью таймера трансляции';
		f.setAttribute('scrolling', 'no');
		// Относительный путь: работает и в Electron (file://), и по http.
		f.src = `widgets/uptime/index.html?preview=1&cb=${Date.now()}`;
		f.onload = () => {
			if (this.iframe !== f) return;
			this.loaded = true;
			const l = document.getElementById('ut-stage-loading');
			if (l) l.classList.add('is-hidden');
			this.scale();
			this.store.broadcastAction('UPTIME_REQUEST_STATE', {});
		};
		f.onerror = () => {
			if (this.iframe !== f) return;
			const l = document.getElementById('ut-stage-loading');
			if (l) l.classList.add('is-hidden');
			this.toast.error('Не удалось загрузить превью виджета.');
		};
		frame.appendChild(f);
		this.iframe = f;
		clearTimeout(this.loadTimer);
		this.loadTimer = setTimeout(() => {
			if (!this.loaded) {
				const l = document.getElementById('ut-stage-loading');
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
		document.querySelectorAll('iframe#ut-preview-iframe').forEach(f => f.remove());
		this.loaded = false;
	}
	scale() {
		const stage = document.getElementById('ut-stage');
		if (!stage || !this.iframe) return;
		const w = stage.clientWidth;
		const h = stage.clientHeight;
		if (w <= 0 || h <= 0) return;
		const s = Math.min(w / WIDGET_W, h / WIDGET_H) * 0.9;
		this.iframe.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
	}
	evaluate(state) {
		const c = uptimeOf(state);
		const active = c.isActive === undefined ? true : isTrue(c.isActive);
		const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
		const stage = document.getElementById('ut-stage');
		if (stage) {
			stage.classList.toggle('is-off', !active);
			stage.style.setProperty('--stage-accent', accent);
		}
		const off = document.getElementById('ut-stage-off');
		if (off) off.classList.toggle('is-hidden', active);
		const loading = document.getElementById('ut-stage-loading');
		if (loading && this.loaded) loading.classList.add('is-hidden');
		this.scale();
	}
}