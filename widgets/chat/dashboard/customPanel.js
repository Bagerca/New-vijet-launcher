// ФАЙЛ: widgets/chat/dashboard/customPanel.js
/* ФАЙЛ: widgets/chat/dashboard/customPanel.js — v2
* ПАНЕЛЬ «КАСТОМНЫЕ БАБЛЫ» БЕЗ ПРЕВЬЮ-КАРТОЧЕК.
*
* Состав: мастер-тумблер → выпадающий список видов + «Посмотреть» →
* список назначений (системные и ручные) с точечным тумблером и снятием →
* строка назначения нового ника.
*
* «Посмотреть» отдаёт выбранный вид наружу (onInspect): детальный осмотр
* рисует BubbleInspector ПОВЕРХ верхнего стенда, а не в этой панели.
*
* Список назначений строит skins.personalAssignments(): системный реестр
* включён по умолчанию, перекрытия конфига его гасят или меняют вид.
*/
import '../custom/index.js';
import { normalizeChatConfig } from '../config.js';
import { customSkins, getSkin, personalAssignments, ensureSkinCss } from '../skins.js';
import { ic, esc, setText } from './constants.js';

const NICK_RE = /^[a-z0-9_а-яё.-]{2,28}$/i;

export class CustomPanel {
constructor({ root, store, toast, onInspect }) {
this.root = root;
this.store = store;
this.toast = toast;
this.onInspect = onInspect;
this._sigList = '';
this._sigOptions = '';
this._mounted = false;
}

_conf() { return normalizeChatConfig(this.store.getState().config.widgets.chat); }

_set(patch) {
try { this.store.updateConfig({ widgets: { chat: patch } }); return true; }
catch (e) {
console.error('[ChatDash:custom] Не сохранилось:', e);
this.toast.error('Настройка не сохранилась.');
return false;
}
}

mount() {
this._mounted = true;
// Стили кастомных баблов нужны и панели (осмотр), и превью — греем заранее.
Promise.all(customSkins().map(s => ensureSkinCss(s))).catch(() => {});
this._syncOptions();
console.log('[ChatDash:custom] смонтирован (список видов + осмотр + назначения)');
}

unmount() {
this._mounted = false;
this._sigList = '';
this._sigOptions = '';
}

/** Текущий выбранный вид: значение селекта, иначе из конфига. */
selectedKind() {
const sel = document.getElementById('cd-cb-kind');
const v = sel ? String(sel.value || '') : '';
return v || this._conf().customSkin;
}

_syncOptions() {
const sel = document.getElementById('cd-cb-kind');
if (!sel) return;
const skins = customSkins();
const sig = skins.map(s => s.id).join('|');
if (sig !== this._sigOptions) {
this._sigOptions = sig;
sel.innerHTML = skins.length
? skins.map(s => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('')
: '<option value="">Кастомных баблов нет</option>';
}
const c = this._conf();
const want = skins.some(s => s.id === c.customSkin) ? c.customSkin : (skins[0] ? skins[0].id : '');
if (sel.value !== want) sel.value = want;
sel.disabled = skins.length === 0;
const view = document.getElementById('cd-cb-view');
if (view) {
view.disabled = skins.length === 0;
view.title = skins.length ? 'Открыть бабл крупно на верхнем превью' : 'Сначала добавьте кастомный бабл';
}
const hint = document.getElementById('cd-cb-hint');
if (hint) {
const skin = skins.find(s => s.id === sel.value);
const text = skin ? skin.hint : 'Добавьте custom/<id>.js и подключите его в custom/index.js.';
if (hint.textContent !== text) hint.textContent = text;
}
}

onChange(e) {
const t = e.target;
if (!t || t.id !== 'cd-cb-kind') return false;
const id = String(t.value || '');
if (!id) return true;
this._set({ customSkin: id });
this._syncOptions();
return true;
}

inspect() {
const id = this.selectedKind();
if (!id) { this.toast.info('Кастомных баблов пока нет.'); return; }
if (this.onInspect) this.onInspect(id);
}

assign() {
const input = document.getElementById('cd-cb-nick');
if (!input) return;
const nick = input.value.trim().toLowerCase();
if (!nick) { this.toast.info('Введите ник зрителя.'); return; }
if (!NICK_RE.test(nick)) { this.toast.error('Ник выглядит некорректно.'); return; }
const c = this._conf();
const kind = this.selectedKind();
if (!kind) { this.toast.info('Сначала выберите вид бабла.'); return; }
const map = { ...c.userSkins, [nick]: kind };
if (this._set({ userSkins: map })) {
this.toast.success(`${nick} получит «${getSkin(kind).title}».`);
input.value = '';
}
}

/** Точечный тумблер строки: выключить бабл / вернуть системный. */
toggle(nick) {
const c = this._conf();
const row = personalAssignments(c).find(r => r.nick === nick);
if (!row) return;
const map = { ...c.userSkins };
if (row.enabled) {
map[nick] = { skin: row.skin, enabled: false };
if (this._set({ userSkins: map })) this.toast.info(`Бабл для ${nick} выключен.`);
} else if (row.origin === 'system') {
delete map[nick];
if (this._set({ userSkins: map })) this.toast.success(`${nick}: системный бабл возвращён.`);
} else {
map[nick] = row.skin;
if (this._set({ userSkins: map })) this.toast.success(`Бабл для ${nick} включён.`);
}
}

/** Снять назначение: ручное — удалить, системное с перекрытием — сбросить. */
remove(nick) {
const c = this._conf();
const row = personalAssignments(c).find(r => r.nick === nick);
if (!row) return;
const map = { ...c.userSkins };
delete map[nick];
if (!this._set({ userSkins: map })) return;
if (row.origin === 'system') this.toast.info(`${nick}: перекрытие снято, системный бабл вернулся.`);
else this.toast.info(`Назначение для ${nick} удалено.`);
}

onKey(e) {
if (e.key === 'Enter' && e.target && e.target.id === 'cd-cb-nick') {
e.preventDefault();
this.assign();
return true;
}
return false;
}

render(state) {
if (!this._mounted) return;
const c = normalizeChatConfig(state.config.widgets.chat);
this._syncOptions();

const rows = personalAssignments(c);
const enabled = rows.filter(r => r.enabled).length;
setText('cd-cb-count', `${enabled} / ${rows.length}`);

const sig = JSON.stringify(rows) + '#' + c.customBubbles;
if (sig === this._sigList) return;
this._sigList = sig;

const list = document.getElementById('cd-cb-list');
const empty = document.getElementById('cd-cb-empty-list');
if (empty) empty.classList.toggle('is-hidden', rows.length > 0);
if (!list) return;

list.innerHTML = rows.map(r => {
const skin = getSkin(r.skin);
const removable = r.origin === 'manual' || r.overridden;
const removeTitle = r.origin === 'system' ? 'Снять перекрытие — вернуть системный бабл' : 'Удалить назначение';
return `
<div class="cd-cb-row ${r.enabled ? '' : 'is-off'}">
<span class="cd-cb-nick">${esc(r.nick)}</span>
<span class="cd-cb-src ${r.origin === 'system' ? 'is-system' : ''}">${r.origin === 'system' ? 'СИСТЕМА' : 'ВРУЧНУЮ'}</span>
<span class="cd-cb-kind">${esc(skin.title)}</span>
<label class="cd-cb-switch" title="${r.enabled ? 'Выключить бабл для этого зрителя' : 'Включить бабл для этого зрителя'}">
<input type="checkbox" data-cd-act="cb-toggle" data-arg="${esc(r.nick)}" ${r.enabled ? 'checked' : ''} aria-label="Бабл для ${esc(r.nick)}">
<span class="cd-cb-track"></span>
</label>
${removable
? `<button class="cd-mini-btn is-danger" type="button" data-cd-act="cb-del" data-arg="${esc(r.nick)}" title="${removeTitle}" aria-label="${removeTitle}">${ic(r.origin === 'system' ? 'sync' : 'trash')}</button>`
: '<span class="cd-cb-lock" title="Системный бабл включён по умолчанию">' + ic('lock') + '</span>'}
</div>`;
}).join('');
}
}