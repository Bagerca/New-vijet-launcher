/* ФАЙЛ: widgets/uptime/dashboard/Dashboard.js — v1 (оркестратор: CSS-first, телеметрия, статус, жизненный цикл) */
import { store } from '../../../js/store.js';
import { Toast } from '../../../js/components/toast.js';
import { renderTemplate } from './template.js';
import { StageController } from './stage.js';
import { SettingsPanel } from './settingsPanel.js';
import {
	CSS_FILES, CSS_TIMEOUT, LIVE_TTL, BRAND_ACCENT,
	normalizeHex, isTrue, fmtUptime, setText, uptimeOf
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
			console.error(`[UptimeDash:css] Файл стиля не загрузился: ${href}`);
			link.remove();
			resolve(false);
		};
		document.head.appendChild(link);
	});
}
function preload() {
	if (cssPromise) return cssPromise;
	const t0 = performance.now();
	console.log('[UptimeDash:css] preload: параллельная загрузка стилей...');
	const loadAll = Promise.all(CSS_FILES.map(loadOneCss)).then((results) => {
		const ok = results.every(Boolean);
		if (ok) console.log(`[UptimeDash:css] Стили готовы за ${Math.round(performance.now() - t0)}мс`);
		else console.warn('[UptimeDash:css] Часть стилей недоступна — возможен деградированный вид.');
		return ok;
	});
	let guardTimer = null;
	const guard = new Promise((resolve) => {
		guardTimer = setTimeout(() => {
			console.warn(`[UptimeDash:css] Таймаут ${CSS_TIMEOUT}мс — рендерим без ожидания стилей.`);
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
	el.className = `ut-badge ${cls}`;
	el.innerHTML = `<span class="ut-badge-dot"></span>${text}`;
}
/** Время с экстраполяцией: между heartbeat'ами таймер не «замирает». */
function liveSeconds(live) {
	if (!live || !live.live) return 0;
	return Math.max(0, Number(live.seconds || 0) + Math.max(0, (Date.now() - live.ts) / 1000));
}

/* ---------- статус-бейджи, полоса «сейчас», телеметрия ---------- */
function renderStatus(state, live) {
	const c = uptimeOf(state);
	const active = c.isActive === undefined ? true : isTrue(c.isActive);
	const test = isTrue(c.testMode);
	const accent = normalizeHex(c.accentColor, BRAND_ACCENT);
	const online = Boolean(state.serverOnline);

	setBadge('ut-badge-server', online ? 'ut-badge-live' : 'ut-badge-off', online ? 'СЕРВЕР ONLINE' : 'СЕРВЕР OFFLINE');
	setBadge('ut-badge-state', active ? 'ut-badge-live' : 'ut-badge-warn', active ? 'НА ЭКРАНЕ' : 'СКРЫТ');
	if (live) {
		setBadge('ut-badge-live',
			live.testMode ? 'ut-badge-warn' : (live.live ? 'ut-badge-live' : 'ut-badge-off'),
			live.testMode ? 'ТЕСТ-РЕЖИМ' : (live.live ? 'В ЭФИРЕ' : 'ОФФЛАЙН'));
	} else {
		setBadge('ut-badge-live', test ? 'ut-badge-warn' : 'ut-badge-off', test ? 'ТЕСТ ВКЛ.' : 'НЕТ ДАННЫХ');
	}
	setBadge('ut-badge-source',
		live ? (live.source === 'obs' ? 'ut-badge-live' : 'ut-badge-info') : 'ut-badge-off',
		live ? (live.source === 'obs' ? 'СИГНАЛ ИЗ OBS' : 'СИГНАЛ ИЗ ПРЕВЬЮ') : 'НЕТ СИГНАЛА');

	let title = active ? 'Ожидание виджета' : 'Таймер скрыт';
	let time = '--:--';
	let dot = 'idle';
	if (live) {
		if (live.testMode) { title = 'Тест-режим: «В ЭФИРЕ» без стрима'; dot = 'live'; }
		else if (live.live) { title = 'Трансляция в эфире'; dot = 'live'; }
		else { title = 'Оффлайн — таймер на нуле'; dot = 'off'; }
		time = fmtUptime(liveSeconds(live));
	}
	setText('ut-now-title', title);
	setText('ut-now-time', time);
	setText('ut-now-source', live ? (live.source === 'obs' ? 'OBS STUDIO' : 'ПРЕВЬЮ') : 'НЕТ СИГНАЛА');
	const dotEl = document.getElementById('ut-now-dot');
	if (dotEl) dotEl.className = `ut-now-dot is-${dot}`;
	const now = document.getElementById('ut-now');
	if (now) {
		now.classList.toggle('is-off', !active);
		now.style.setProperty('--now-accent', accent);
	}

	setText('ut-tel-status', live ? (live.testMode ? 'ТЕСТ-РЕЖИМ' : (live.live ? 'В ЭФИРЕ' : 'ОФФЛАЙН')) : 'нет сигнала');
	setText('ut-tel-time', live ? time : '—');
	setText('ut-tel-source', live ? (live.source === 'obs' ? 'OBS Studio' : 'Превью лаунчера') : '—');
	setText('ut-tel-channel', (live && live.channel) || state.config.twitchChannel || '—');
	setText('ut-tel-updated', live ? `${Math.max(0, Math.round((Date.now() - live.ts) / 1000))} с назад` : '—');
}

function evaluate() {
	if (!ctx) return;
	try {
		const state = store.getState();
		const live = pickLive();
		renderStatus(state, live);
		ctx.stage.evaluate(state);
		ctx.settings.render(state);
	} catch (e) {
		console.error('[UptimeDash] evaluate провален:', e);
	}
}

/* ---------- жизненный цикл ---------- */
function mount(params, state) {
	const root = document.getElementById('ut-main');
	if (!root) return;
	unmount();
	preload();
	const toast = new Toast(document.getElementById('ut-toasts'), { className: 'ut-toast' });
	ctx = {
		root, toast,
		stage: new StageController({ root, store, toast }),
		settings: new SettingsPanel({ root, store, toast }),
		live: { obs: null, preview: null },
		unsub: null, unsubAction: null, tick: null
	};
	ctx.stage.mount();
	ctx.settings.mount();
	ctx.unsub = store.subscribe(() => evaluate());
	ctx.unsubAction = store.onAction((action, payload) => {
		if (!ctx || action !== 'UPTIME_STATE' || !payload) return;
		const source = payload.source === 'obs' ? 'obs' : 'preview';
		ctx.live[source] = {
			source,
			active: payload.active !== false,
			testMode: Boolean(payload.testMode),
			live: Boolean(payload.live),
			seconds: Number(payload.seconds) || 0,
			text: String(payload.text || ''),
			channel: payload.channel || null,
			ts: Number(payload.ts || Date.now())
		};
		evaluate();
	});
	// 1с — чтобы большое время тикало плавно между heartbeat'ами виджета.
	ctx.tick = setInterval(() => evaluate(), 1000);
	evaluate();
	store.broadcastAction('UPTIME_REQUEST_STATE', {});
	console.log('[UptimeDash] v1 смонтирован', params);
}
function onParamsChange(params) {
	if (!ctx) return false;
	return (params?.id || 'player') === 'uptime';
}
function unmount() {
	if (!ctx) return;
	console.log('[UptimeDash] Размонтирование');
	if (ctx.unsub) ctx.unsub();
	if (ctx.unsubAction) ctx.unsubAction();
	if (ctx.tick) clearInterval(ctx.tick);
	ctx.stage.unmount();
	ctx.settings.unmount();
	ctx = null;
	// Стили (ut-css-*) намеренно остаются в <head> — кэш между вкладками против FOUC.
	document.querySelectorAll('iframe#ut-preview-iframe').forEach(f => f.remove());
}