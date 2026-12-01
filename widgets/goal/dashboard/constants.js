/* ФАЙЛ: widgets/goal/dashboard/constants.js — v1 (общие данные дашборда шкалы цели) */
import { icons } from '../../../js/utils/icons.js';

export const ic = (n) => (typeof icons[n] === 'function' ? icons[n]() : '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const BRAND_COLOR = '#00ff66';
export const GOAL_DEFAULTS = { isActive: true, goalTarget: 200, goalTitle: 'ФОЛЛОВЕРЫ:', goalColor: BRAND_COLOR };
export const TARGET_MIN = 1;
export const TARGET_MAX = 1000000;
export const TARGET_RANGE_MIN = 10;
export const TARGET_RANGE_MAX = 1000;
export const TARGET_STEP = 10;
export const LIVE_TTL = 14000;
export const WIDGET_W = 440;
export const WIDGET_H = 100;
export const LOG_KEY = 'gd_goal_log_v1';
export const LOG_MAX = 60;
export const ARM_MS = 3000;

export const CSS_VERSION = 'v1';
export const CSS_TIMEOUT = 3000;
export const CSS_FILES = [
	{ id: 'gd-css-base', href: `widgets/goal/dashboard/styles/base.css?${CSS_VERSION}` },
	{ id: 'gd-css-stage', href: `widgets/goal/dashboard/styles/stage.css?${CSS_VERSION}` },
	{ id: 'gd-css-panels', href: `widgets/goal/dashboard/styles/panels.css?${CSS_VERSION}` }
];

export const COMMANDS = [
	{ cmd: '!goalshow', copy: '!goalshow on', title: 'Показать / скрыть шкалу: on, off (без аргумента — переключить)' },
	{ cmd: '!goal', copy: '!goal 200', title: 'Цель по фолловерам: число' },
	{ cmd: '!goaltext', copy: '!goaltext ФОЛЛОВЕРЫ:', title: 'Подпись цели' },
	{ cmd: '!goalc', copy: '!goalc #00ff66', title: 'Цвет шкалы: hex' }
];

export const SCOPES = [
	{ id: 'preview', label: 'Превью', title: 'Симуляция только в превью лаунчера — на стрим не уходит' },
	{ id: 'all', label: 'Везде', title: 'Симуляция и в превью, и в OBS — осторожно на живом стриме' }
];

export function isTrue(v) { return v === true || String(v) === 'true'; }
export function clampInt(value, min, max, fallback) {
	const n = parseInt(value, 10);
	if (isNaN(n)) return fallback;
	return Math.max(min, Math.min(max, n));
}
export function normalizeHex(value, fallback) {
	let h = String(value ?? '').trim();
	if (!h) return fallback;
	if (!h.startsWith('#')) h = '#' + h;
	if (/^#[0-9a-f]{3}$/i.test(h)) h = '#' + h.slice(1).split('').map(c => c + c).join('');
	return /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : fallback;
}
export function goalOf(state) { return state.config.widgets.goal || {}; }
export function goalActive(conf) { return conf.isActive === undefined ? true : isTrue(conf.isActive); }
export function goalTarget(conf) { return clampInt(conf.goalTarget, TARGET_MIN, TARGET_MAX, 200); }
export function fmtInt(n) {
	try { return (Number(n) || 0).toLocaleString('ru-RU'); }
	catch (e) { return String(Number(n) || 0); }
}
export function percentOf(followers, target) {
	return Math.max(0, Math.min(100, (Number(followers) || 0) / Math.max(1, Number(target) || 1) * 100));
}
export function setText(id, value) {
	const el = document.getElementById(id);
	const next = String(value);
	if (el && el.textContent !== next) el.textContent = next;
}
export function paintRange(input) {
	if (!input) return;
	const min = Number(input.min || 0);
	const max = Number(input.max || 100);
	const val = Number(input.value);
	const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
	input.style.setProperty('--range-fill', `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`);
}