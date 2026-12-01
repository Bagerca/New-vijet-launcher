/* ФАЙЛ: widgets/goal/dashboard/Dashboard.js — v1 (оркестратор: CSS-first, телеметрия, статус, жизненный цикл) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { ControlsPanel } from './controlsPanel.js';
import { LogPanel } from './logPanel.js';
import {
	CSS_FILES, CSS_TIMEOUT, LIVE_TTL, BRAND_COLOR,
	normalizeHex, goalOf, goalActive, goalTarget, fmtInt, percentOf, setText
} from './constants.js';

export default { render: renderTemplate, preload, mount, onParamsChange, unmount };

let ctx = null;
let cssPromise = null;

/* ---------- стили: параллельные <link>, идемпотентно, никогда не реджектится ---------- */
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
			console.error(`[GoalDash:css] Файл стиля не загрузился: ${href}`);
			link.remove();
			resolve(false);
		};
		document.head.appendChild(link);
	});
}
function preload() {
	if (cssPromise) return cssPromise;
	const t0 = performance.now();
	console.log('[GoalDash:css] preload: параллельная загрузка стилей...');
	const loadAll = Promise.all(CSS_FILES.map(loadOneCss)).then((results) => {
		const ok = results.every(Boolean);
		if (ok) console.log(`[GoalDash:css] Стили готовы за ${Math.round(performance.now() - t0)}мс`);
		else console.warn('[GoalDash:css] Часть стилей недоступна — возможен деградированный вид.');
		return ok;
	});
	let guardTimer = null;
	const guard = new Promise((resolve) => {
		guardTimer = setTimeout(() => {
			console.warn(`[GoalDash:css] Таймаут ${CSS_TIMEOUT}мс — рендерим без ожидания стилей.`);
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

/* ---------- helpers ---------- */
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
	el.className = `gd-badge ${cls}`;
	el.innerHTML = `<span class="gd-badge-dot"></span>${text}`;
}

/* ---------- статус-бейджи и полоса «сейчас» ---------- */
function renderStatus(state, live) {
	const c = goalOf(state);
	const active = goalActive(c);
	const target = goalTarget(c);
	const color = normalizeHex(c.goalColor, BRAND_COLOR);
	const online = Boolean(state.serverOnline);
	const followers = live ? Number(live.followers) || 0 : 0;
	const percent = live ? Number(live.percent) || percentOf(followers, target) : 0;
	const completed = live ? Boolean(live.completed) : false;
	const simulated = live ? Boolean(live.simulated) : false;

	setBadge('gd-badge-server', online ? 'gd-badge-live' : 'gd-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
	setBadge('gd-badge-state', active ? 'gd-badge-live' : 'gd-badge-warn', active ? 'НА ЭКРАНЕ' : 'СКРЫТА');
	setBadge('gd-badge-source',
		live ? (live.source === 'obs' ? 'gd-badge-live' : 'gd-badge-info') : 'gd-badge-off',
		live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

	setText('gd-now-percent', `${Math.round(percent)}%`);
	setText('gd-now-current', fmtInt(followers));
	setText('gd-now-target', fmtInt(target));
	const fill = document.getElementById('gd-now-fill');
	if (fill) fill.style.width = `${percent.toFixed(2)}%`;
	const flag = document.getElementById('gd-now-flag');
	if (flag) {
		flag.textContent = completed ? 'ЦЕЛЬ ДОСТИГНУТА' : (simulated ? 'ТЕСТ-ЗНАЧЕНИЕ' : 'В ПРОЦЕССЕ');
		flag.classList.toggle('is-done', completed);
		flag.classList.toggle('is-sim', simulated && !completed);
	}
	setText('gd-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
	const now = document.getElementById('gd-now');
	if (now) {
		now.classList.toggle('is-off', !active);
		now.style.setProperty('--now-accent', completed ? '#F59E0B' : color);
	}
}

function evaluate() {
	if (!ctx) return;
	try {
		const state = store.getState();
		const live = pickLive();
		renderStatus(state, live);
		ctx.stage.evaluate(state, live);
		ctx.controls.render(state);
		ctx.log.render(state, live);
	} catch (e) {
		console.error('[GoalDash] evaluate провален:', e);
	}
}

/* ---------- жизненный цикл ---------- */
function mount(params, state) {
	const root = document.getElementById('gd-main');
	if (!root) return;
	unmount();
	preload();
	const toast = new Toast(document.getElementById('gd-toasts'), { className: 'gd-toast' });
	ctx = {
		root, toast,
		stage: new StageController({ root, store, toast }),
		controls: new ControlsPanel({ root, store, toast, getLive: () => pickLive() }),
		log: new LogPanel({ root, toast }),
		live: { obs: null, preview: null },
		seen: new Set(),
		unsub: null, unsubAction: null, tick: null
	};
	ctx.stage.mount();
	ctx.controls.mount();
	ctx.log.mount();
	ctx.unsub = store.subscribe(() => evaluate());
	ctx.unsubAction = store.onAction((action, payload) => {
		if (!ctx || !payload) return;
		if (action === 'GOAL_STATE') {
			const source = payload.source === 'obs' ? 'obs' : 'preview';
			ctx.live[source] = {
				source,
				active: payload.active !== false,
				followers: Number(payload.followers) || 0,
				realFollowers: Number(payload.realFollowers) || 0,
				simulated: Boolean(payload.simulated),
				target: Number(payload.target) || 200,
				percent: Number(payload.percent) || 0,
				completed: Boolean(payload.completed),
				channel: payload.channel || null,
				ts: Number(payload.ts || Date.now())
			};
			evaluate();
			return;
		}
		if (action === 'GOAL_GAIN') {
			const source = payload.source === 'obs' ? 'obs' : 'preview';
			const obsFresh = ctx.live.obs && Date.now() - ctx.live.obs.ts < LIVE_TTL;
			if (source === 'preview' && obsFresh) return;
			const ts = Number(payload.ts || Date.now());
			const key = `${source}:${ts}:${payload.followers}`;
			if (ctx.seen.has(key)) return;
			ctx.seen.add(key);
			if (ctx.seen.size > 400) ctx.seen.clear();
			ctx.log.push({ ts, delta: Number(payload.delta) || 0, followers: Number(payload.followers) || 0 });
			evaluate();
		}
	});
	ctx.tick = setInterval(() => evaluate(), 1000);
	evaluate();
	store.broadcastAction('GOAL_REQUEST_STATE', {});
	console.log('[GoalDash] v1 смонтирован', params);
}
function onParamsChange(params) {
	if (!ctx) return false;
	return (params?.id || 'player') === 'goal';
}
function unmount() {
	if (!ctx) return;
	console.log('[GoalDash] Размонтирование');
	if (ctx.unsub) ctx.unsub();
	if (ctx.unsubAction) ctx.unsubAction();
	if (ctx.tick) clearInterval(ctx.tick);
	ctx.stage.unmount();
	ctx.controls.unmount();
	ctx.log.unmount();
	ctx = null;
	// Стили (gd-css-*) намеренно остаются в <head> — кэш между вкладками против FOUC.
	document.querySelectorAll('iframe#gd-preview-iframe').forEach(f => f.remove());
}