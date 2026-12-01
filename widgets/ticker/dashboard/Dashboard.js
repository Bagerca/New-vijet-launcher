/* ФАЙЛ: widgets/ticker/dashboard/Dashboard.js — v1 (оркестратор: CSS-first, телеметрия, статус, жизненный цикл) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { MessagesPanel } from './messagesPanel.js';
import { ControlsPanel } from './controlsPanel.js';
import { LogPanel } from './logPanel.js';
import {
	CSS_FILES, CSS_TIMEOUT, LIVE_TTL, normalizeHex, tickerOf, tickerActive, setText
} from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

let ctx = null;
let cssPromise = null;

function loadOneCss({ id, href }) {
	return new Promise((resolve) => {
		const existing = document.getElementById(id);
		if (existing) {
			if (existing.dataset.loaded === '1') { resolve(true); return; }
			existing.addEventListener('load', () => resolve(true), { once: true });
			existing.addEventListener('error', () => resolve(false), { once: true });
			return;
		}
		const link = document.createElement('link');
		link.id = id;
		link.rel = 'stylesheet';
		link.href = href;
		link.dataset.loaded = '0';
		link.onload = () => { link.dataset.loaded = '1'; resolve(true); };
		link.onerror = () => {
			console.error(`[TickerDash:css] Файл стиля не загрузился: ${href}`);
			link.remove();
			resolve(false);
		};
		document.head.appendChild(link);
	});
}
function preload() {
	if (cssPromise) return cssPromise;
	const t0 = performance.now();
	console.log('[TickerDash:css] preload: параллельная загрузка стилей...');
	const loadAll = Promise.all(CSS_FILES.map(loadOneCss)).then((results) => {
		const ok = results.every(Boolean);
		if (ok) console.log(`[TickerDash:css] Стили готовы за ${Math.round(performance.now() - t0)}мс`);
		else console.warn('[TickerDash:css] Часть стилей недоступна — возможен деградированный вид.');
		return ok;
	});
	let guardTimer = null;
	const guard = new Promise((resolve) => {
		guardTimer = setTimeout(() => {
			console.warn(`[TickerDash:css] Таймаут ${CSS_TIMEOUT}мс — рендерим без ожидания стилей.`);
			resolve(false);
		}, CSS_TIMEOUT);
	});
	cssPromise = Promise.race([loadAll, guard]).then((ok) => {
		if (guardTimer) { clearTimeout(guardTimer); guardTimer = null; }
		if (!ok) cssPromise = null;
		return ok;
	});
	return cssPromise;
}

function pickLive() {
	if (!ctx) return null;
	const now = Date.now();
	const { obs, preview } = ctx.live;
	if (obs && now - obs.ts < LIVE_TTL) return obs;
	if (preview && now - preview.ts < LIVE_TTL) return preview;
	return null;
}
function setBadge(id, cls, text) {
	const el = document.getElementById(id);
	if (!el) return;
	el.className = `tk-badge ${cls}`;
	el.innerHTML = `<span class="tk-badge-dot"></span>${text}`;
}

function renderStatus(state, live) {
	const c = tickerOf(state);
	const active = tickerActive(c);
	const accent = normalizeHex(c.accentColor, '#00ff66');
	const online = Boolean(state.serverOnline);
	setBadge('tk-badge-server', online ? 'tk-badge-live' : 'tk-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
	setBadge('tk-badge-state', active ? 'tk-badge-live' : 'tk-badge-warn', active ? 'НА ЭКРАНЕ' : 'СКРЫТА');
	setBadge('tk-badge-source',
		live ? (live.source === 'obs' ? 'tk-badge-live' : 'tk-badge-info') : 'tk-badge-off',
		live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

	const cur = live && live.current ? live.current : null;
	setText('tk-now-text', cur ? cur.text : (active ? 'Ожидание следующей новости' : 'Строка выключена'));
	const badgeEl = document.getElementById('tk-now-badge');
	if (badgeEl) {
		const label = cur ? cur.badge : String(c.badgeText ?? 'ИНФО');
		const color = cur ? cur.color : accent;
		if (badgeEl.textContent !== label) badgeEl.textContent = label;
		badgeEl.style.setProperty('--badge-accent', color);
	}
	setText('tk-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

	const now = Date.now();
	let ratio = 0;
	let count = '—';
	if (live && live.state === 'showing' && live.showUntil > live.showStart) {
		ratio = Math.max(0, Math.min(1, (now - live.showStart) / (live.showUntil - live.showStart)));
		count = 'в эфире';
	} else if (live && live.nextAt && live.interval) {
		const span = live.interval * 1000;
		ratio = Math.max(0, Math.min(1, 1 - (live.nextAt - now) / span));
		const rest = Math.max(0, Math.ceil((live.nextAt - now) / 1000));
		count = `через ${rest} с`;
	}
	const fill = document.getElementById('tk-now-fill');
	if (fill) fill.style.width = `${(ratio * 100).toFixed(2)}%`;
	setText('tk-now-count', count);
	const strip = document.getElementById('tk-now');
	if (strip) {
		strip.classList.toggle('is-off', !active);
		strip.style.setProperty('--now-accent', cur ? cur.color : accent);
	}
}

function evaluate() {
	if (!ctx) return;
	try {
		const state = store.getState();
		const live = pickLive();
		renderStatus(state, live);
		ctx.stage.evaluate(state, live);
		ctx.messages.render(state);
		ctx.controls.render(state);
	} catch (e) {
		console.error('[TickerDash] evaluate провален:', e);
	}
}

function mount(params, state) {
	const root = document.getElementById('tk-main');
	if (!root) return;
	unmount();
	preload();
	const toast = new Toast(document.getElementById('tk-toasts'), { className: 'tk-toast' });
	ctx = {
		root, toast,
		stage: new StageController({ root, store, toast }),
		messages: new MessagesPanel({ root, store, toast }),
		controls: new ControlsPanel({ root, store, toast }),
		log: new LogPanel({ root, toast }),
		live: { obs: null, preview: null },
		seen: new Set(),
		unsub: null, unsubAction: null, tick: null
	};
	ctx.stage.mount();
	ctx.messages.mount();
	ctx.controls.mount();
	ctx.log.mount();
	ctx.unsub = store.subscribe(() => evaluate());
	ctx.unsubAction = store.onAction((action, payload) => {
		if (!ctx || !payload) return;
		if (action === 'TICKER_STATE') {
			const source = payload.source === 'obs' ? 'obs' : 'preview';
			ctx.live[source] = {
				source,
				active: payload.active !== false,
				state: String(payload.state || 'idle'),
				current: payload.current || null,
				queue: Number(payload.queue) || 0,
				bagLeft: Number(payload.bagLeft) || 0,
				total: Number(payload.total) || 0,
				speed: Number(payload.speed) || 120,
				interval: Number(payload.interval) || 60,
				shown: Number(payload.shown) || 0,
				nextAt: Number(payload.nextAt) || 0,
				showStart: Number(payload.showStart) || 0,
				showUntil: Number(payload.showUntil) || 0,
				ts: Number(payload.ts || Date.now())
			};
			evaluate();
			return;
		}
		if (action === 'TICKER_SHOWN') {
			const source = payload.source === 'obs' ? 'obs' : 'preview';
			const obsFresh = ctx.live.obs && Date.now() - ctx.live.obs.ts < LIVE_TTL;
			if (source === 'preview' && obsFresh) return;
			const key = `${source}:${payload.ts}:${payload.text}`;
			if (ctx.seen.has(key)) return;
			ctx.seen.add(key);
			if (ctx.seen.size > 400) ctx.seen.clear();
			ctx.log.push(payload);
			evaluate();
		}
	});
	ctx.tick = setInterval(() => evaluate(), 500);
	evaluate();
	store.broadcastAction('TICKER_REQUEST_STATE', {});
	console.log('[TickerDash] v1 смонтирован', params);
}
function onParamsChange(params) {
	if (!ctx) return false;
	return (params?.id || 'player') === 'ticker';
}
function unmount() {
	if (!ctx) return;
	console.log('[TickerDash] Размонтирование');
	if (ctx.unsub) ctx.unsub();
	if (ctx.unsubAction) ctx.unsubAction();
	if (ctx.tick) clearInterval(ctx.tick);
	ctx.stage.unmount();
	ctx.messages.unmount();
	ctx.controls.unmount();
	ctx.log.unmount();
	ctx = null;
	document.querySelectorAll('iframe#tk-preview-iframe').forEach(f => f.remove());
}