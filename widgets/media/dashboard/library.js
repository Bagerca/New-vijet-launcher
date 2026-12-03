/* ФАЙЛ: widgets/media/dashboard/library.js — v8 (Фаза C: youTubeId — ре-экспорт единого парсера)
 *
 * Локальная копия парсера удалена: она была третьей из четырёх и принимала
 * legacy /v/ID, которого плеер не понимал. Теперь источник один — data/youtube.js.
 * Поведение сохранено: для карточки медиа нужен именно ID видео,
 * поэтому используется youTubeVideoId (приоритет видео над ?list=).
 */
import { MediaLibrary } from '../media-db.js';
import { copyText } from '../../../js/utils/clipboard.js';
import { youTubeVideoId } from '../../../data/youtube.js';
import { ic, esc, customOf, ARM_MS } from './constants.js';

export const youTubeId = youTubeVideoId;

export const SORT_OPTIONS = [
  { id: 'title', label: 'А → Я' },
  { id: 'title-desc', label: 'Я → А' }
];

const CATEGORIES = ['game', 'series'];

export function normalizeCover(path) {
  const s = String(path || '').trim();
  if (!s) return null;
  if (/^(https?:|data:|blob:)/i.test(s)) return s;
  return s.replace(/^\/+/, '');
}

export function libraryEntries(custom) {
  const out = [];
  try {
    for (const [id, e] of Object.entries(MediaLibrary)) {
      out.push({ id, title: e.title || id, cover: e.cover || '', themeColor: e.themeColor || '#ff007f', type: e.type === 'series' ? 'series' : 'game', meta: Array.isArray(e.meta) ? e.meta : [], custom: false });
    }
    (Array.isArray(custom) ? custom : []).forEach(c => {
      const id = String(c && c.id || '').toLowerCase();
      if (!id || MediaLibrary[id]) return;
      out.push({ id, title: String(c.title || id), cover: String(c.cover || ''), themeColor: String(c.themeColor || '#ff4d85'), type: c.type === 'series' ? 'series' : 'game', meta: Array.isArray(c.meta) ? c.meta : [], custom: true });
    });
  } catch (e) {
    console.error('[MediaLib] Библиотека недоступна:', e);
  }
  return out;
}

export function mediaLookup(state) {
  const c = state.config.widgets.media || {};
  const vid = youTubeId(c.ytLink);
  if (vid) return { kind: 'youtube', vid, entry: null, color: '#FF0000' };
  const id = String(c.libId || '').toLowerCase();
  const entry = libraryEntries(customOf(state)).find(x => x.id === id) || null;
  return { kind: entry ? entry.type : 'none', vid: null, entry, color: entry ? entry.themeColor : '#ff4d85' };
}

function initialsOf(title) {
  const w = String(title || '').split(' ').filter(Boolean);
  if (w.length > 1) return (w[0][0] + w[1][0]).toUpperCase();
  return String(title || '??').substring(0, 2).toUpperCase();
}

const normCat = (v) => CATEGORIES.includes(v) ? v : 'game';
const normSort = (v) => SORT_OPTIONS.some(s => s.id === v) ? v : 'title';

export class LibraryController {
  constructor({ root, store, toast, params, onPick, onHash, onCreate, onEdit, onDelete }) {
    this.root = root; this.store = store; this.toast = toast;
    this.onPick = onPick; this.onHash = onHash;
    this.onCreate = onCreate; this.onEdit = onEdit; this.onDelete = onDelete;
    this.filter = ''; this.cat = normCat(params?.cat); this.sort = normSort(params?.sort);
    this.rows = new Map(); this.sortOpen = false;
    this.armedId = null; this.armTimer = null;
    this.clickHandler = null; this.keyHandler = null; this.searchHandler = null; this.docHandler = null;
    // _perf: кэш merged-списка и сигнатура последнего рендера
    this._entries = null; this._entriesKey = null; this._rev = 0; this._sig = '';
    this._catBtns = []; this._createEl = null;
  }

  mount() {
    const panel = this.root.querySelector('.md-lib-panel');
    const search = document.getElementById('md-lib-search');
    this._catBtns = Array.from(this.root.querySelectorAll('[data-md-cat]'));
    this._createEl = document.getElementById('md-lib-create-card');
    this.clickHandler = (e) => this._onClick(e);
    this.keyHandler = (e) => this._onKey(e);
    this.searchHandler = (e) => { this.filter = e.target.value; this.render(this.store.getState()); };
    this.docHandler = (e) => { if (this.sortOpen && !(e.target.closest && e.target.closest('#md-sort'))) this._closeSort(); };
    if (panel) { panel.addEventListener('click', this.clickHandler); panel.addEventListener('keydown', this.keyHandler); }
    if (search) search.addEventListener('input', this.searchHandler);
    document.addEventListener('click', this.docHandler);
    this._sig = '';
  }

  unmount() {
    const panel = this.root.querySelector('.md-lib-panel');
    const search = document.getElementById('md-lib-search');
    if (panel) { panel.removeEventListener('click', this.clickHandler); panel.removeEventListener('keydown', this.keyHandler); }
    if (search) search.removeEventListener('input', this.searchHandler);
    if (this.docHandler) document.removeEventListener('click', this.docHandler);
    if (this.armTimer) clearTimeout(this.armTimer);
    this.rows.clear(); this.sortOpen = false; this.armedId = null;
    this._entries = null; this._entriesKey = null; this._sig = '';
    this._catBtns = []; this._createEl = null;
  }

  setParams(params) { this.cat = normCat(params?.cat); this.sort = normSort(params?.sort); this._closeSort(); }

  _entriesFor(custom) {
    if (custom === this._entriesKey && this._entries) return this._entries;
    this._entriesKey = custom;
    this._rev++;
    this._entries = libraryEntries(custom);
    return this._entries;
  }

  _disarm() {
    this.armedId = null;
    if (this.armTimer) { clearTimeout(this.armTimer); this.armTimer = null; }
    this.root.querySelectorAll('.md-lib-del.is-armed').forEach(b => { b.classList.remove('is-armed'); b.innerHTML = ic('trash'); });
  }

  _onClick(e) {
    const t = e.target;
    if (t.closest('.md-lib-create-card')) { e.preventDefault(); this.onCreate(''); return; }
    if (t.closest('#md-lib-create-empty')) { e.preventDefault(); this.onCreate(this.filter.trim()); return; }
    if (t.closest('#md-sort-btn')) { e.preventDefault(); this.sortOpen ? this._closeSort() : this._openSort(); return; }
    const opt = t.closest('.md-sort-opt');
    if (opt) { e.preventDefault(); this._setSort(opt.getAttribute('data-value')); this._closeSort(); const b = document.getElementById('md-sort-btn'); if (b) b.focus(); return; }
    const catBtn = t.closest('[data-md-cat]');
    if (catBtn) { e.preventDefault(); this.cat = normCat(catBtn.getAttribute('data-md-cat')); this.onHash({ cat: this.cat === 'game' ? null : this.cat }); this.render(this.store.getState()); return; }
    if (t.closest('#md-lib-reset')) { e.preventDefault(); this.filter = ''; const s = document.getElementById('md-lib-search'); if (s) { s.value = ''; s.focus(); } this.render(this.store.getState()); return; }
    const idChip = t.closest('.md-lib-id');
    if (idChip) { e.preventDefault(); e.stopPropagation(); this._copyId(idChip); return; }
    const edit = t.closest('.md-lib-edit');
    if (edit) { e.preventDefault(); e.stopPropagation(); this.onEdit(edit.getAttribute('data-id')); return; }
    const del = t.closest('.md-lib-del');
    if (del) {
      e.preventDefault(); e.stopPropagation();
      const id = del.getAttribute('data-id');
      if (this.armedId !== id) {
        this._disarm(); this.armedId = id;
        del.classList.add('is-armed'); del.innerHTML = ic('check'); del.title = 'Подтвердите удаление';
        this.toast.info('Удаление своей карточки — нажмите корзину ещё раз.');
        this.armTimer = setTimeout(() => this._disarm(), ARM_MS);
      } else { this._disarm(); this.onDelete(id); }
      return;
    }
    const card = t.closest('.md-lib-card');
    if (card && !card.classList.contains('md-lib-create-card')) {
      e.preventDefault();
      const id = card.getAttribute('data-id');
      const entry = this._entriesFor(customOf(this.store.getState())).find(x => x.id === id);
      card.classList.add('is-picked'); setTimeout(() => { if (card.isConnected) card.classList.remove('is-picked'); }, 420);
      this.onPick(id, entry);
    }
  }

  _onKey(e) {
    const card = e.target.closest && e.target.closest('.md-lib-card');
    if (card && e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); card.click(); return; }
    const inSort = e.target.closest && e.target.closest('#md-sort');
    if (!inSort) return;
    const btn = document.getElementById('md-sort-btn');
    const pop = document.getElementById('md-sort-pop');
    const opts = pop ? Array.from(pop.querySelectorAll('.md-sort-opt')) : [];
    if (e.key === 'Escape') { if (this.sortOpen) { e.preventDefault(); this._closeSort(); if (btn) btn.focus(); } return; }
    if (e.target === btn) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); this._openSort(); const a = opts.find(o => o.classList.contains('is-active')) || opts[0]; if (a) a.focus(); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const i = opts.indexOf(document.activeElement); const n = e.key === 'ArrowDown' ? Math.min(opts.length - 1, i + 1) : Math.max(0, i - 1); if (opts[n]) opts[n].focus(); }
    else if (e.key === 'Tab') this._closeSort();
  }

  async _copyId(chip) {
    const id = chip.getAttribute('data-id');
    const text = `!media ${id}`;
    const ok = await copyText(text);
    if (!ok) { this.toast.error(`Не удалось скопировать. Команда: ${text}`); return; }
    this.toast.success(`Скопировано: ${text}`);
    chip.classList.add('is-copied'); const old = chip.innerHTML; chip.innerHTML = ic('check');
    setTimeout(() => { if (chip.isConnected) { chip.classList.remove('is-copied'); chip.innerHTML = old; } }, 1200);
  }

  _openSort() { const r = document.getElementById('md-sort'), p = document.getElementById('md-sort-pop'), b = document.getElementById('md-sort-btn'); if (!r || !p || !b) return; this.sortOpen = true; r.classList.add('is-open'); p.hidden = false; b.setAttribute('aria-expanded', 'true'); }
  _closeSort() { const r = document.getElementById('md-sort'), p = document.getElementById('md-sort-pop'), b = document.getElementById('md-sort-btn'); this.sortOpen = false; if (r) r.classList.remove('is-open'); if (p) p.hidden = true; if (b) b.setAttribute('aria-expanded', 'false'); }
  _setSort(v) { this.sort = normSort(v); this.onHash({ sort: this.sort === 'title' ? null : this.sort }); this._syncSortUI(); this.render(this.store.getState()); }

  _syncSortUI() {
    const r = document.getElementById('md-sort'), l = document.getElementById('md-sort-val'), p = document.getElementById('md-sort-pop');
    const cur = SORT_OPTIONS.find(s => s.id === this.sort) || SORT_OPTIONS[0];
    if (r) r.setAttribute('data-value', this.sort);
    if (l && l.textContent !== cur.label) l.textContent = cur.label;
    if (p) p.querySelectorAll('.md-sort-opt').forEach(o => { const on = o.getAttribute('data-value') === this.sort; o.classList.toggle('is-active', on); o.setAttribute('aria-selected', on ? 'true' : 'false'); });
  }

  _visible(entries) {
    const q = this.filter.trim().toLowerCase();
    const list = entries.filter(item => {
      if (item.type !== this.cat) return false;
      if (!q) return true;
      return `${item.title} ${item.id} ${item.meta.join(' ')}`.toLowerCase().includes(q);
    });
    const byTitle = (a, b) => a.title.localeCompare(b.title, 'ru');
    if (this.sort === 'title-desc') list.sort((a, b) => byTitle(b, a));
    else list.sort(byTitle);
    return list;
  }

  _makeCard(item) {
    const el = document.createElement('div');
    el.className = 'md-lib-card'; el.setAttribute('role', 'button'); el.tabIndex = 0;
    el.setAttribute('data-id', item.id); el.style.setProperty('--card-accent', item.themeColor);
    el.title = `${item.title} — показать на экране`;

    const cover = document.createElement('span'); cover.className = 'md-lib-cover';
    const fb = document.createElement('span'); fb.className = 'md-lib-initials'; fb.textContent = initialsOf(item.title); cover.appendChild(fb);
    const url = normalizeCover(item.cover);
    if (url && url !== 'generated') { const img = document.createElement('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.onerror = () => img.classList.add('is-broken'); img.src = url; cover.appendChild(img); }
    const shade = document.createElement('span'); shade.className = 'md-lib-shade'; cover.appendChild(shade);
    const type = document.createElement('span'); type.className = 'md-lib-type'; type.innerHTML = item.type === 'series' ? ic('alert_movie') : ic('alert_game'); type.title = item.type === 'series' ? 'Кино / сериал' : 'Игра'; cover.appendChild(type);
    if (item.custom) { const cb = document.createElement('span'); cb.className = 'md-lib-custom'; cb.textContent = 'СВОЯ'; cover.appendChild(cb); }
    const flag = document.createElement('span'); flag.className = 'md-lib-flag'; flag.textContent = 'В ЭФИРЕ'; cover.appendChild(flag);

    if (item.custom) {
      const acts = document.createElement('span'); acts.className = 'md-lib-acts';
      const ed = document.createElement('button'); ed.type = 'button'; ed.className = 'md-lib-edit'; ed.setAttribute('data-id', item.id); ed.title = 'Настроить карточку'; ed.innerHTML = ic('settings');
      const dl = document.createElement('button'); dl.type = 'button'; dl.className = 'md-lib-del'; dl.setAttribute('data-id', item.id); dl.title = 'Удалить карточку'; dl.innerHTML = ic('trash');
      acts.appendChild(ed); acts.appendChild(dl); cover.appendChild(acts);
    }

    const body = document.createElement('span'); body.className = 'md-lib-body';
    const title = document.createElement('span'); title.className = 'md-lib-title'; title.textContent = item.title;
    const meta = document.createElement('span'); meta.className = 'md-lib-meta'; meta.textContent = item.meta.filter(Boolean).join(' · ') || '—';
    const idc = document.createElement('button'); idc.type = 'button'; idc.className = 'md-lib-id'; idc.setAttribute('data-id', item.id); idc.title = `Скопировать команду !media ${item.id}`; idc.textContent = item.id;
    body.appendChild(title); body.appendChild(meta); body.appendChild(idc);

    el.appendChild(cover); el.appendChild(body);
    return el;
  }

  render(state) {
    const grid = document.getElementById('md-lib-grid');
    if (!grid) return;
    const entries = this._entriesFor(customOf(state));
    const c = state.config.widgets.media || {};
    const hasLink = Boolean(String(c.ytLink || '').trim());
    const liveId = hasLink ? null : String(c.libId || '').toLowerCase();
    const list = this._visible(entries);

    let catTotal = 0;
    for (const x of entries) if (x.type === this.cat) catTotal++;

    // Сигнатура: если ничего не изменилось — не трогаем DOM вообще (анти-лаг).
    const sig = [this.cat, this.sort, this.filter, liveId, catTotal, this._rev, list.map(x => x.id).join(',')].join('|');
    if (sig === this._sig) return;
    this._sig = sig;

    const count = document.getElementById('md-lib-count');
    if (count) count.textContent = `${list.length} / ${catTotal}`;
    this._syncSortUI();
    this._catBtns.forEach(b => { const on = b.getAttribute('data-md-cat') === this.cat; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });

    const empty = document.getElementById('md-lib-empty');
    if (empty) empty.classList.toggle('is-hidden', list.length > 0);
    const emptyCreate = document.getElementById('md-lib-create-empty');
    if (emptyCreate) {
      const q = this.filter.trim();
      emptyCreate.classList.toggle('is-hidden', !q);
      const lbl = document.getElementById('md-lib-create-empty-label');
      if (lbl) lbl.textContent = q ? `Создать «${q}»` : 'Создать карточку';
    }

    const seen = new Set();
    // Фантомная карточка создания всегда первая: реальные карточки вставляем после неё.
    let cursor = (this._createEl && this._createEl.isConnected) ? this._createEl.nextElementSibling : grid.firstElementChild;
    for (const item of list) {
      seen.add(item.id);
      let el = this.rows.get(item.id);
      if (!el || !el.isConnected) { el = this._makeCard(item); this.rows.set(item.id, el); }
      el.classList.toggle('is-live', item.id === liveId);
      if (el === cursor) cursor = cursor.nextElementSibling; else grid.insertBefore(el, cursor);
    }
    for (const [id, el] of this.rows) if (!seen.has(id)) { el.remove(); this.rows.delete(id); }
  }
}