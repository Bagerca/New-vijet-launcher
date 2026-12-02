/* ФАЙЛ: widgets/media/dashboard/editor.js — v1 (создание/редактирование своей карточки, обложка через IPC) */
import { MediaLibrary } from '../media-db.js';
import { setHashParams, getHashParams } from '../../../js/utils/hashParams.js';
import { ic, esc, customOf, slugify, ID_RE, TITLE_MAX, META_MAX, CUSTOM_MAX, COVER_MAX_BYTES } from './constants.js';
import { normalizeCover } from './library.js';

const COVER_SIDE = 520;

function api() { return window.obsAPI || null; }

export class EditorController {
  constructor({ store, toast, widgetId }) {
    this.store = store; this.toast = toast; this.widgetId = widgetId;
    this.root = null; this.dialog = null;
    this.editId = null; this.idDirty = false;
    this.pending = null;      // { source:'file'|'url', dataUrl?, url?, color? }
    this.coverMode = 'none';  // none | file | url
    this._onClick = null; this._onInput = null; this._onChange = null; this._onCancel = null;
    this._dropOver = null; this._dropLeave = null; this._drop = null;
  }
  mount(root) {
    this.root = root;
    const dlg = document.createElement('dialog');
    dlg.id = 'md-ed-dialog';
    dlg.className = 'modal-dialog md-ed-dialog';
    dlg.setAttribute('aria-label', 'Своя карточка медиа');
    dlg.innerHTML = `
<div class="modal-content">
<header class="modal-header">
<h3 class="modal-title" id="md-ed-title">${ic('plus')} Своя карточка</h3>
<button class="modal-close" type="button" data-md-ed-close aria-label="Закрыть">${ic('close')}</button>
</header>
<div class="modal-body md-ed-body">
<div class="md-ed-seg" role="group" aria-label="Тип карточки">
<button class="md-ed-seg-btn is-active" type="button" data-md-ed-type="game">${ic('alert_game')} Игра</button>
<button class="md-ed-seg-btn" type="button" data-md-ed-type="series">${ic('alert_movie')} Кино</button>
</div>
<label class="md-ed-field"><span class="md-ed-label">Название</span>
<input type="text" class="md-ed-input" id="md-ed-name" maxlength="${TITLE_MAX}" placeholder="Например: Silksong"></label>
<label class="md-ed-field"><span class="md-ed-label">ID для команды <em class="md-ed-cmd" id="md-ed-cmd">!media …</em></span>
<input type="text" class="md-ed-input md-ed-mono" id="md-ed-id" maxlength="25" placeholder="auto из названия">
<span class="md-ed-note" id="md-ed-id-note">Латиница, цифры, дефис. Уникальный среди встроенных и своих.</span></label>
<div class="md-ed-meta">
<label class="md-ed-field"><span class="md-ed-label" id="md-ed-m1-label">Жанр</span><input type="text" class="md-ed-input" id="md-ed-m1" maxlength="${META_MAX}" placeholder="Метроидвания"></label>
<label class="md-ed-field"><span class="md-ed-label" id="md-ed-m2-label">Студия</span><input type="text" class="md-ed-input" id="md-ed-m2" maxlength="${META_MAX}" placeholder="Team Cherry"></label>
<label class="md-ed-field"><span class="md-ed-label" id="md-ed-m3-label">Год</span><input type="text" class="md-ed-input" id="md-ed-m3" maxlength="${META_MAX}" placeholder="2025"></label>
</div>
<div class="md-ed-field">
<span class="md-ed-label">Обложка</span>
<div class="md-ed-drop" id="md-ed-drop" role="button" tabindex="0" aria-label="Загрузить обложку">
<span class="md-ed-drop-ic">${ic('download')}</span>
<span class="md-ed-drop-body"><span class="md-ed-drop-title">Перетащите изображение или нажмите</span><span class="md-ed-drop-sub">JPEG / PNG / WebP, ужимается до ${COVER_SIDE}px</span></span>
<input type="file" id="md-ed-file" accept="image/jpeg,image/png,image/webp" hidden>
</div>
<div class="md-ed-urlrow">
<input type="text" class="md-ed-input" id="md-ed-url" placeholder="…или ссылка https:// на обложку">
<button class="md-ed-mini" type="button" id="md-ed-url-apply" title="Применить ссылку">${ic('check')}</button>
<button class="md-ed-mini is-danger" type="button" id="md-ed-cover-clear" title="Убрать обложку">${ic('trash')}</button>
</div>
<div class="md-ed-preview" id="md-ed-preview"><img id="md-ed-preview-img" alt=""><span class="md-ed-preview-fb" id="md-ed-preview-fb">??</span></div>
</div>
<div class="md-ed-colorrow">
<span>Цвет акцента</span>
<span class="md-ed-hex" id="md-ed-hex">#ff4d85</span>
<input type="color" class="md-ed-color" id="md-ed-color" value="#ff4d85" aria-label="Цвет акцента">
<button class="md-ed-mini" type="button" id="md-ed-fromcover" title="Взять цвет из обложки">${ic('palette')}</button>
</div>
<label class="md-ed-check"><input type="checkbox" id="md-ed-shownow" checked><span>Сразу в эфир после сохранения</span></label>
<div class="md-ed-note is-error is-hidden" id="md-ed-error"></div>
<div class="md-ed-actions">
<button class="md-ed-btn" type="button" data-md-ed-close>Отмена</button>
<button class="md-ed-btn is-primary" type="button" id="md-ed-save">${ic('check')} Сохранить</button>
</div>
</div>
</div>`;
    root.appendChild(dlg);
    this.dialog = dlg;
    this._onClick = (e) => this._click(e);
    this._onInput = (e) => this._input(e);
    this._onChange = (e) => this._change(e);
    this._onCancel = (e) => { e.preventDefault(); this.closeViaHash(); };
    dlg.addEventListener('click', this._onClick);
    dlg.addEventListener('input', this._onInput);
    dlg.addEventListener('change', this._onChange);
    dlg.addEventListener('cancel', this._onCancel);
    const drop = dlg.querySelector('#md-ed-drop');
    this._dropOver = (e) => { e.preventDefault(); drop.classList.add('is-over'); };
    this._dropLeave = (e) => { e.preventDefault(); drop.classList.remove('is-over'); };
    this._drop = (e) => { e.preventDefault(); drop.classList.remove('is-over'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) this._readFile(f); };
    drop.addEventListener('dragover', this._dropOver);
    drop.addEventListener('dragleave', this._dropLeave);
    drop.addEventListener('drop', this._drop);
    console.log('[MediaEditor] смонтирован');
  }
  unmount() {
    if (this.dialog) {
      try { if (this.dialog.open) this.dialog.close(); } catch (e) {}
      this.dialog.removeEventListener('click', this._onClick);
      this.dialog.removeEventListener('input', this._onInput);
      this.dialog.removeEventListener('change', this._onChange);
      this.dialog.removeEventListener('cancel', this._onCancel);
      const drop = this.dialog.querySelector('#md-ed-drop');
      if (drop) { drop.removeEventListener('dragover', this._dropOver); drop.removeEventListener('dragleave', this._dropLeave); drop.removeEventListener('drop', this._drop); }
      this.dialog.remove();
    }
    this.dialog = null; this.root = null;
  }
  setParam(params) {
    if (params && params.modal === 'editor') this.open(params.card || null, params.draft || '');
    else this._close();
  }
  openViaHash(cardId, draft) { setHashParams({ modal: 'editor', card: cardId || null, draft: draft || null, id: this.widgetId }); }
  closeViaHash() {
    if (getHashParams().modal === 'editor') setHashParams({ modal: null, card: null, draft: null, id: this.widgetId });
    else this._close();
  }
  open(cardId, draft) {
    if (!this.dialog) return;
    this.editId = cardId || null;
    this.idDirty = Boolean(cardId);
    this.pending = null; this.coverMode = 'none';
    const custom = customOf(this.store.getState());
    const entry = cardId ? custom.find(c => c.id === cardId) : null;
    const type = entry ? entry.type : 'game';
    this._setType(type);
    this._val('md-ed-name', entry ? entry.title : (draft || ''));
    this._val('md-ed-id', entry ? entry.id : slugify(draft || ''));
    this._val('md-ed-m1', entry && entry.meta[0] || '');
    this._val('md-ed-m2', entry && entry.meta[1] || '');
    this._val('md-ed-m3', entry && entry.meta[2] || '');
    this._val('md-ed-color', entry ? entry.themeColor : '#ff4d85');
    this._val('md-ed-url', '');
    const checked = this.dialog.querySelector('#md-ed-shownow'); if (checked) checked.checked = !entry;
    const title = this.dialog.querySelector('#md-ed-title');
    if (title) title.innerHTML = `${entry ? ic('settings') : ic('plus')} ${entry ? 'Настроить карточку' : 'Своя карточка'}`;
    if (entry && entry.cover && entry.cover !== 'generated') {
      if (/^https?:/i.test(entry.cover)) { this.coverMode = 'url'; this.pending = { source: 'url', url: entry.cover }; this._val('md-ed-url', entry.cover); }
      else { this.coverMode = 'file'; this.pending = { source: 'file', dataUrl: null, url: entry.cover, existing: true }; }
    }
    this._error('');
    this._syncId(); this._syncPreview(); this._syncColor();
    if (!this.dialog.open) { try { this.dialog.showModal(); } catch (e) { console.error('[MediaEditor] showModal:', e); } }
    const name = this.dialog.querySelector('#md-ed-name'); if (name) name.focus();
  }
  _close() { if (this.dialog && this.dialog.open) { try { this.dialog.close(); } catch (e) {} } }
  _val(id, v) { const el = this.dialog && this.dialog.querySelector('#' + id); if (el) el.value = v; }
  _get(id) { const el = this.dialog && this.dialog.querySelector('#' + id); return el ? el.value : ''; }
  _setType(type) {
    this.type = type === 'series' ? 'series' : 'game';
    this.dialog.querySelectorAll('[data-md-ed-type]').forEach(b => b.classList.toggle('is-active', b.getAttribute('data-md-ed-type') === this.type));
    const m1 = this.dialog.querySelector('#md-ed-m1-label'), m2 = this.dialog.querySelector('#md-ed-m2-label'), m3 = this.dialog.querySelector('#md-ed-m3-label');
    if (this.type === 'series') { if (m1) m1.textContent = 'Тип'; if (m2) m2.textContent = 'Студия'; if (m3) m3.textContent = 'Год'; }
    else { if (m1) m1.textContent = 'Жанр'; if (m2) m2.textContent = 'Студия'; if (m3) m3.textContent = 'Год'; }
  }
  _error(msg) { const el = this.dialog.querySelector('#md-ed-error'); if (el) { el.textContent = msg; el.classList.toggle('is-hidden', !msg); } }
  _syncId() {
    const id = this._get('md-ed-id').trim().toLowerCase();
    const cmd = this.dialog.querySelector('#md-ed-cmd'); if (cmd) cmd.textContent = id ? `!media ${id}` : '!media …';
    const note = this.dialog.querySelector('#md-ed-id-note');
    if (!note) return;
    if (!id) { note.textContent = 'Латиница, цифры, дефис. Уникальный среди встроенных и своих.'; note.classList.remove('is-error'); return; }
    const clash = Boolean(MediaLibrary[id]) || customOf(this.store.getState()).some(c => c.id === id && c.id !== this.editId);
    if (!ID_RE.test(id)) { note.textContent = 'ID: 2–25 символов, a-z 0-9 - _ , начинается с буквы/цифры.'; note.classList.add('is-error'); }
    else if (clash) { note.textContent = `ID «${id}» уже занят. Выберите другой.`; note.classList.add('is-error'); }
    else { note.textContent = 'ID свободен.'; note.classList.remove('is-error'); }
  }
  _syncColor() { const hex = this.dialog.querySelector('#md-ed-hex'); if (hex) hex.textContent = this._get('md-ed-color'); }
  _syncPreview() {
    const img = this.dialog.querySelector('#md-ed-preview-img');
    const fb = this.dialog.querySelector('#md-ed-preview-fb');
    const name = this._get('md-ed-name') || '??';
    const initials = name.split(' ').filter(Boolean).length > 1 ? (name.split(' ')[0][0] + name.split(' ')[1][0]).toUpperCase() : name.substring(0, 2).toUpperCase();
    if (fb) fb.textContent = initials;
    let url = null;
    if (this.pending) url = this.pending.source === 'url' ? this.pending.url : (this.pending.dataUrl || this.pending.url);
    if (img) {
      const norm = url ? normalizeCover(url) : null;
      if (norm && img.dataset.src !== norm) { img.dataset.src = norm; img.src = norm; img.classList.remove('is-broken'); img.onerror = () => img.classList.add('is-broken'); }
      else if (!norm) { img.dataset.src = ''; img.removeAttribute('src'); img.classList.add('is-broken'); }
    }
  }
  _click(e) {
    const t = e.target;
    if (t === this.dialog) { this.closeViaHash(); return; }
    if (t.closest('[data-md-ed-close]')) { e.preventDefault(); this.closeViaHash(); return; }
    const typeBtn = t.closest('[data-md-ed-type]');
    if (typeBtn) { e.preventDefault(); this._setType(typeBtn.getAttribute('data-md-ed-type')); return; }
    if (t.closest('#md-ed-drop')) { e.preventDefault(); const f = this.dialog.querySelector('#md-ed-file'); if (f) f.click(); return; }
    if (t.closest('#md-ed-url-apply')) {
      e.preventDefault();
      const url = this._get('md-ed-url').trim();
      if (!/^https?:\/\//i.test(url)) { this._error('Ссылка на обложку должна начинаться с http:// или https://'); return; }
      this.pending = { source: 'url', url }; this.coverMode = 'url'; this._error(''); this._syncPreview(); return;
    }
    if (t.closest('#md-ed-cover-clear')) { e.preventDefault(); this.pending = null; this.coverMode = 'none'; this._val('md-ed-url', ''); this._syncPreview(); return; }
    if (t.closest('#md-ed-fromcover')) { e.preventDefault(); this._colorFromCover(); return; }
    if (t.closest('#md-ed-save')) { e.preventDefault(); this._save(); return; }
  }
  _input(e) {
    const t = e.target;
    if (t.id === 'md-ed-name') { if (!this.idDirty) this._val('md-ed-id', slugify(t.value)); this._syncId(); this._syncPreview(); }
    else if (t.id === 'md-ed-id') { this.idDirty = true; this._syncId(); }
    else if (t.id === 'md-ed-color') this._syncColor();
  }
  _change(e) {
    const t = e.target;
    if (t.id === 'md-ed-file') { const f = t.files && t.files[0]; t.value = ''; if (f) this._readFile(f); }
  }
  _readFile(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { this._error('Поддерживаются JPEG, PNG, WebP.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, COVER_SIDE / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
          let dataUrl = cv.toDataURL('image/jpeg', 0.82);
          if (dataUrl.length > COVER_MAX_BYTES * 1.37) dataUrl = cv.toDataURL('image/jpeg', 0.6);
          const color = this._avgColor(g, w, h);
          this.pending = { source: 'file', dataUrl, color };
          this.coverMode = 'file';
          this._val('md-ed-url', '');
          this._error(''); this._syncPreview();
        } catch (err) { this._error('Не удалось обработать изображение: ' + err.message); }
      };
      img.onerror = () => this._error('Файл не читается как изображение.');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => this._error('Не удалось прочитать файл.');
    reader.readAsDataURL(file);
  }
  _avgColor(g, w, h) {
    try {
      const d = g.getImageData(0, 0, w, h).data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 16) {
        const R = d[i], G = d[i + 1], B = d[i + 2];
        const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
        if (mx > 240 || mx < 24) continue;
        r += R; gg += G; b += B; n++;
      }
      if (!n) return null;
      const to = (v) => Math.round(v / n).toString(16).padStart(2, '0');
      return `#${to(r)}${to(gg)}${to(b)}`;
    } catch (e) { return null; }
  }
  _colorFromCover() {
    if (this.pending && this.pending.color) { this._val('md-ed-color', this.pending.color); this._syncColor(); this.toast.info('Цвет взят из обложки.'); }
    else this.toast.info('Цвет из обложки доступен после загрузки файла.');
  }
  async _resolveCover() {
    if (!this.pending) return 'generated';
    if (this.pending.source === 'url') return this.pending.url;
    if (this.pending.existing && this.pending.url) return this.pending.url;
    const a = api();
    if (a && typeof a.saveMediaCover === 'function' && this.pending.dataUrl) {
      try {
        const res = await a.saveMediaCover({ dataUrl: this.pending.dataUrl, name: this._get('md-ed-id') || 'cover' });
        if (res && res.status === 'ok' && res.path) return res.path;
        console.warn('[MediaEditor] IPC обложки вернул:', res);
      } catch (e) { console.warn('[MediaEditor] IPC обложки упал, fallback dataURL:', e); }
    }
    return this.pending.dataUrl || 'generated';
  }
  async _save() {
    const title = this._get('md-ed-name').trim();
    const id = this._get('md-ed-id').trim().toLowerCase();
    if (!title) { this._error('Введите название.'); return; }
    if (!ID_RE.test(id)) { this._error('Некорректный ID.'); return; }
    if (MediaLibrary[id] || customOf(this.store.getState()).some(c => c.id === id && c.id !== this.editId)) { this._error(`ID «${id}» занят.`); return; }
    const custom = customOf(this.store.getState()).slice();
    if (!this.editId && custom.length >= CUSTOM_MAX) { this._error(`Лимит своих карточек: ${CUSTOM_MAX}.`); return; }
    const cover = await this._resolveCover();
    const entry = {
      id, title: title.slice(0, TITLE_MAX), type: this.type,
      meta: [this._get('md-ed-m1'), this._get('md-ed-m2'), this._get('md-ed-m3')].map(s => s.trim()).filter(Boolean).slice(0, 3),
      cover, themeColor: this._get('md-ed-color') || '#ff4d85',
      custom: true, createdAt: Date.now()
    };
    const old = this.editId ? custom.find(c => c.id === this.editId) : null;
    const next = this.editId ? custom.map(c => c.id === this.editId ? entry : c) : [...custom, entry];
    const patch = { custom: next };
    const showNow = this.dialog.querySelector('#md-ed-shownow');
    if (showNow && showNow.checked) { patch.libId = id; patch.ytLink = ''; patch.isActive = true; }
    try {
      this.store.updateConfig({ widgets: { media: patch } });
    } catch (e) { this._error('Не сохранилось: ' + e.message); return; }
    if (old && old.cover && old.cover !== cover && String(old.cover).startsWith('/data/covers/custom/')) {
      const a = api(); if (a && typeof a.deleteMediaCover === 'function') { try { a.deleteMediaCover(old.cover); } catch (e) {} }
    }
    this.toast.success(this.editId ? `Карточка «${entry.title}» обновлена.` : `Карточка «${entry.title}» создана.`);
    console.log('[MediaEditor] сохранено:', entry.id);
    this.closeViaHash();
  }
}