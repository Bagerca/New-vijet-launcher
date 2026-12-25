// ФАЙЛ: widgets/shared/sceneDashboard/controls.js
/* ФАЙЛ: widgets/shared/sceneDashboard/controls.js — v1
* КОНТРОЛЫ ЭКРАНА СЦЕНЫ: тексты, палитры, размер заголовка, лаборатория
* отсчёта, чипы команд, сброс.
*
* Вынесено из sceneDashboard.js v2 без изменений логики и текстов.
* ЕДИНСТВЕННОЕ ОТЛИЧИЕ ОТ МОНОЛИТА: store приходит в конструктор,
* а не берётся из импорта модуля-оркестратора.
*/
import { copyText } from '../../../js/utils/clipboard.js';
import { KINDS } from './constants.js';
import {
ic, LIMITS, PALETTES, TARGETS,
clampInt, sanitizeSceneText, setText, paintRange
} from '../sceneScreens.js';

export class Controls {
constructor({ kind, store, toast }) {
this.kind = kind;
this.K = KINDS[kind];
this.store = store;
this.toast = toast;
this.target = 'all';
this.chipTimers = new Map();
this._mounted = false;
}
mount() { this._mounted = true; this.syncTarget(); }
unmount() {
this._mounted = false;
for (const t of this.chipTimers.values()) clearTimeout(t);
this.chipTimers.clear();
}
conf() { return this.K.normalize(this.K.confOf(this.store.getState())); }
set(patch) {
try { this.store.updateConfig({ widgets: { [this.K.id]: patch } }); return true; }
catch (e) {
console.error('[SceneDash:controls] Не сохранилось:', e);
this.toast.error('Настройка не сохранилась.');
return false;
}
}
syncTarget() {
const root = document.getElementById('sc-main');
if (!root) return;
root.querySelectorAll('[data-sc-act="target"]').forEach(b => {
const on = b.getAttribute('data-arg') === this.target;
b.classList.toggle('is-active', on);
b.setAttribute('aria-pressed', on ? 'true' : 'false');
});
}
setTarget(id) {
if (!TARGETS.some(t => t.id === id)) return;
this.target = id;
this.syncTarget();
this.toast.info({ preview: 'Действия уходят только в превью.', obs: 'Действия уходят в OBS — на стрим.', all: 'Действия уходят и в превью, и в OBS.' }[id]);
}
guard() {
if (this.target !== 'preview' && !this.store.getState().serverOnline) {
this.toast.error('Нет связи с сервером — действие в OBS не доставлено.');
return false;
}
return true;
}
emit(action, extra) {
if (!this.guard()) return false;
this.store.broadcastAction(action, { target: this.target, ...(extra || {}) });
return true;
}
minutes() {
return clampInt(this.K.confOf(this.store.getState()).timerMinutes, LIMITS.timerMinutes[0], LIMITS.timerMinutes[1], 5);
}
stepMinutes(delta) {
const next = clampInt(this.minutes() + delta, LIMITS.timerMinutes[0], LIMITS.timerMinutes[1], 5);
this.set({ timerMinutes: next });
}
onInput(e) {
const t = e.target;
if (!t.hasAttribute || !t.hasAttribute('data-sc-key')) return false;
const key = t.getAttribute('data-sc-key');
if (t.type === 'range') {
const [min, max] = LIMITS[key] || [0, 100];
const v = clampInt(t.value, min, max, min);
paintRange(t);
setText(`${t.id}-val`, `${v}px`);
this.set({ [key]: v });
return true;
}
if (t.type === 'color') {
setText(key === 'accentPink' ? 'sc-pink-hex' : 'sc-green-hex', t.value);
this.set({ [key]: t.value });
return true;
}
if (t.type === 'text' || t.tagName === 'TEXTAREA') {
const max = Number(t.getAttribute('data-sc-max')) || 80;
const multiline = t.getAttribute('data-sc-multiline') === '1';
const clean = sanitizeSceneText(t.value, max, multiline);
setText(`${t.id}-count`, `${clean.length}/${max}`);
this.set({ [key]: clean });
return true;
}
return false;
}
onChange(e) {
const t = e.target;
if (!t.hasAttribute || !t.hasAttribute('data-sc-key') || t.type !== 'checkbox') return false;
const key = t.getAttribute('data-sc-key');
this.set({ [key]: t.checked });
if (key === 'showChatPanel') this.toast.info(t.checked ? 'Колодец чата показан.' : 'Колодец чата скрыт — лента останется поверх фона.');
return true;
}
palette(id) {
const p = PALETTES.find(x => x.id === id);
if (!p) return;
if (this.set({ accentPink: p.pink, accentGreen: p.green })) this.toast.success(`Палитра «${p.label}» применена.`);
}
preset(id) {
const p = this.K.presets.find(x => x.id === id);
if (!p) return;
const patch = this.kind === 'start'
? { text1: p.text1, text2: p.text2, text3: p.text3 }
: { title: p.title, subtitle: p.subtitle };
if (this.set(patch)) this.toast.success(`Текст «${p.label}» применён.`);
}
random() {
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const p = pick(PALETTES);
const t = pick(this.K.presets);
const patch = this.kind === 'start'
? { accentPink: p.pink, accentGreen: p.green, text1: t.text1, text2: t.text2, text3: t.text3 }
: { accentPink: p.pink, accentGreen: p.green, title: t.title, subtitle: t.subtitle, titleSize: 60 + Math.floor(Math.random() * 50) };
if (this.set(patch)) this.toast.success('Случайный стиль применён.');
}
reset() {
try {
this.store.resetWidgetToDefaults(this.K.id);
this.toast.success('Настройки экрана сброшены.');
} catch (e) {
console.error('[SceneDash:controls] Сброс не удался:', e);
this.toast.error('Сброс не удался.');
}
}
async copyChip(chip, text) {
const ok = await copyText(text);
if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
this.toast.success(`Скопировано: ${text}`);
const iconEl = chip.querySelector('.sc-chip-ic');
if (iconEl) iconEl.innerHTML = ic('check');
chip.classList.add('is-copied');
const old = this.chipTimers.get(chip);
if (old) clearTimeout(old);
this.chipTimers.set(chip, setTimeout(() => {
this.chipTimers.delete(chip);
if (!chip.isConnected) return;
chip.classList.remove('is-copied');
const el = chip.querySelector('.sc-chip-ic');
if (el) el.innerHTML = ic('copy');
}, 1400));
}
render(state, live) {
if (!this._mounted) return;
const c = this.K.normalize(this.K.confOf(state));
const root = document.getElementById('sc-main');
if (!root) return;
root.querySelectorAll('[data-sc-key]').forEach(el => {
const key = el.getAttribute('data-sc-key');
const v = c[key];
if (v === undefined || document.activeElement === el) return;
if (el.type === 'checkbox') {
if (el.checked !== Boolean(v)) el.checked = Boolean(v);
} else if (el.type === 'color') {
if (el.value !== String(v)) el.value = String(v);
} else if (el.type === 'range') {
if (el.value !== String(v)) el.value = String(v);
paintRange(el);
} else if (el.value !== String(v)) {
el.value = String(v);
}
if (el.type === 'text' || el.tagName === 'TEXTAREA') {
const max = Number(el.getAttribute('data-sc-max')) || 80;
setText(`${el.id}-count`, `${String(v).length}/${max}`);
}
});
setText('sc-pink-hex', c.accentPink);
setText('sc-green-hex', c.accentGreen);
if (this.kind === 'end') setText('sc-title-size-val', `${c.titleSize}px`);
root.querySelectorAll('[data-sc-act="palette"]').forEach(b => {
const p = PALETTES.find(x => x.id === b.getAttribute('data-arg'));
const on = Boolean(p) && p.pink === c.accentPink && p.green === c.accentGreen;
b.classList.toggle('is-active', on);
b.setAttribute('aria-pressed', on ? 'true' : 'false');
});
if (this.kind === 'start') {
const m = this.minutes();
setText('sc-min-val', m);
const minus = document.getElementById('sc-min-minus');
const plus = document.getElementById('sc-min-plus');
if (minus) minus.disabled = m <= LIMITS.timerMinutes[0];
if (plus) plus.disabled = m >= LIMITS.timerMinutes[1];
const pause = document.getElementById('sc-pause');
if (pause) {
const paused = Boolean(live && live.paused);
pause.innerHTML = paused ? `${ic('play')} Продолжить` : `${ic('pause')} Пауза`;
pause.classList.toggle('is-armed', paused);
pause.disabled = Boolean(live && live.done);
}
}
}
}