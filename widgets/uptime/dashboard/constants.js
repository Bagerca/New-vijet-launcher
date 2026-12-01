/* ФАЙЛ: widgets/uptime/dashboard/constants.js — v1 (общие данные дашборда таймера) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const BRAND_ACCENT = '#ff0050';
export const LIVE_TTL = 14000;
export const WIDGET_W = 300;
export const WIDGET_H = 100;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
	{ id: 'ut-css-base', href: `widgets/uptime/dashboard/styles/base.css?${CSS_VERSION}` },
	{ id: 'ut-css-stage', href: `widgets/uptime/dashboard/styles/stage.css?${CSS_VERSION}` },
	{ id: 'ut-css-panels', href: `widgets/uptime/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const COMMANDS = [
	{ cmd: '!uptime', copy: '!uptime on', title: 'Показать / скрыть таймер: on, off (без аргумента — переключить)' },
	{ cmd: '!uptimetest', copy: '!uptimetest on', title: 'Тест-режим «В ЭФИРЕ» без реального эфира: on, off' },
	{ cmd: '!uptimec', copy: '!uptimec #ff0050', title: 'Цвет акцента: !uptimec #hex' }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function normalizeHex(value, fallback) {
	let h = String(value ?? '').trim();
	if (!h) return fallback;
	if (!h.startsWith('#')) h = '#' + h;
	if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
	return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}
export function uptimeOf(state) { return state.config.widgets.uptime || {}; }
export function fmtUptime(sec) {
	const s = Math.max(0, Math.floor(Number(sec) || 0));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = s % 60;
	const p = (n) => String(n).padStart(2, '0');
	return h > 0 ? `${p(h)}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}
export function setText(id, value) {
	const el = document.getElementById(id);
	const next = String(value);
	if (el && el.textContent !== next) el.textContent = next;
}